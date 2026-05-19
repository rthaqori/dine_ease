"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";
import {
  useNotifications,
  useMarkAsRead,
  useMarkAllAsRead,
} from "@/hooks/useNotifications";
import { Notification } from "@/types/notification";
import { toast } from "sonner";

interface NotificationContextType {
  notifications: Notification[];
  unreadCount: number;
  isLoading: boolean;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  refetch: () => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(
  undefined,
);

export function useNotificationContext() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error(
      "useNotificationContext must be used within a NotificationProvider",
    );
  }
  return context;
}

interface NotificationProviderProps {
  children: React.ReactNode;
}

// Track which notifications have been toasted
const toastedNotificationIds = new Set<string>();

// Helper function to show toast based on notification type
const showNotificationToast = (
  title: string,
  message: string,
  type: string,
  icon: string,
) => {
  const toastOptions = {
    description: message,
    duration: 5000,
    icon: icon,
  };

  switch (type) {
    case "ORDER_PLACED":
    case "ORDER_CONFIRMED":
    case "PAYMENT_RECEIVED":
    case "LOYALTY_POINTS_EARNED":
    case "RESERVATION_CONFIRMED":
      toast.success(title, toastOptions);
      break;

    case "ORDER_CANCELLED":
    case "PAYMENT_FAILED":
    case "RESERVATION_CANCELLED":
      toast.error(title, { ...toastOptions, duration: 6000 });
      break;

    case "ORDER_READY":
    case "ORDER_SERVED":
      toast.info(title, { ...toastOptions, duration: 8000 });
      break;

    default:
      toast.info(title, toastOptions);
  }
};

// Helper function to get toast icon
const getToastIcon = (type: string): string => {
  switch (type) {
    case "ORDER_PLACED":
      return "🛒";
    case "ORDER_READY":
      return "✅";
    case "ORDER_CANCELLED":
      return "❌";
    case "PAYMENT_RECEIVED":
      return "💰";
    case "PAYMENT_FAILED":
      return "⚠️";
    case "LOYALTY_POINTS_EARNED":
      return "⭐";
    case "LOYALTY_POINTS_REDEEMED":
      return "🎁";
    case "RESERVATION_CONFIRMED":
      return "📅";
    case "RESERVATION_CANCELLED":
      return "❌";
    default:
      return "🔔";
  }
};

export function NotificationProvider({ children }: NotificationProviderProps) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const previousUnreadCount = useRef<number>(0);

  const { data, isLoading, refetch } = useNotifications({ limit: 50 });
  const markAsReadMutation = useMarkAsRead();
  const markAllAsReadMutation = useMarkAllAsRead();

  // Poll for new notifications every 10 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      refetch();
    }, 10000);

    return () => clearInterval(interval);
  }, [refetch]);

  useEffect(() => {
    if (data?.data?.notifications) {
      const newNotifications = data.data.notifications;
      const currentUnread = newNotifications.filter((n) => !n.isRead).length;

      // Find new unread notifications
      const newUnreadNotifications = newNotifications.filter(
        (n) => !n.isRead && !toastedNotificationIds.has(n.id),
      );

      // Show toast for each new unread notification
      newUnreadNotifications.forEach((notification: Notification) => {
        // Add to toasted set to prevent duplicate toasts
        toastedNotificationIds.add(notification.id);

        const icon = getToastIcon(notification.type);
        showNotificationToast(
          notification.title,
          notification.message,
          notification.type,
          icon,
        );
      });

      // Update the ref with current unread count
      previousUnreadCount.current = currentUnread;

      setNotifications(newNotifications);
    }
  }, [data]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleMarkAsRead = useCallback(
    async (id: string) => {
      await markAsReadMutation.mutateAsync(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
      );
    },
    [markAsReadMutation],
  );

  const handleMarkAllAsRead = useCallback(async () => {
    await markAllAsReadMutation.mutateAsync();
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    // Clear all toasted IDs when all are marked as read
    toastedNotificationIds.clear();
  }, [markAllAsReadMutation]);

  const value = {
    notifications,
    unreadCount,
    isLoading,
    markAsRead: handleMarkAsRead,
    markAllAsRead: handleMarkAllAsRead,
    refetch,
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}
