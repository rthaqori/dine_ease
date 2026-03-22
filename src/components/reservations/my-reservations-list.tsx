"use client";

import { useState } from "react";
import { format } from "date-fns";
import { CalendarIcon, Clock, Users, Edit, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { UpdateReservationDialog } from "./update-reservation-dialog";
import {
  useCancelReservation,
  useMyReservations,
} from "@/hooks/useReservations";
import {
  canCancelReservation,
  getReservationStatusColor,
  getReservationStatusText,
} from "@/lib/api/reservations-utils";

export function MyReservationsList() {
  const [selectedReservationId, setSelectedReservationId] = useState<
    string | null
  >(null);
  const { data, isLoading, error, refetch } = useMyReservations({
    upcoming: true,
  });
  const cancelReservation = useCancelReservation({
    onSuccess: () => {
      refetch();
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <Card key={i}>
            <CardContent className="p-6">
              <div className="flex justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-20" />
                </div>
                <Skeleton className="h-10 w-24" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="p-6">
          <p className="text-red-500">
            Error loading reservations: {error.message}
          </p>
        </CardContent>
      </Card>
    );
  }

  const reservations = data?.data || [];

  if (reservations.length === 0) {
    return (
      <Card>
        <CardContent className="p-12 text-center">
          <p className="text-muted-foreground">
            No upcoming reservations found
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <ScrollArea className="h-[600px] pr-4">
        <div className="space-y-4">
          {reservations.map((reservation) => {
            const canCancel = canCancelReservation(reservation.reservationDate);

            return (
              <Card key={reservation.id} className="relative overflow-hidden">
                <div
                  className={`absolute top-0 left-0 w-1 h-full bg-${getReservationStatusColor(reservation.status)}-500`}
                />
                <CardContent className="p-6">
                  <div className="flex flex-col md:flex-row justify-between gap-4">
                    <div className="space-y-3 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge
                          variant={
                            getReservationStatusColor(reservation.status) as any
                          }
                        >
                          {getReservationStatusText(reservation.status)}
                        </Badge>
                        {reservation.tables &&
                          reservation.tables.length > 0 && (
                            <Badge variant="outline">
                              Table{" "}
                              {reservation.tables
                                .map((t) => t.tableNumber)
                                .join(", ")}
                            </Badge>
                          )}
                      </div>

                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <CalendarIcon className="h-4 w-4" />
                        <span>
                          {format(
                            new Date(reservation.reservationDate),
                            "EEEE, MMMM d, yyyy",
                          )}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Clock className="h-4 w-4" />
                        <span>
                          {format(
                            new Date(reservation.reservationDate),
                            "h:mm a",
                          )}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Users className="h-4 w-4" />
                        <span>
                          {reservation.partySize}{" "}
                          {reservation.partySize === 1 ? "person" : "people"}
                        </span>
                      </div>

                      {reservation.specialRequests && (
                        <p className="text-sm text-muted-foreground mt-2">
                          <span className="font-medium">Special requests:</span>{" "}
                          {reservation.specialRequests}
                        </p>
                      )}
                    </div>

                    <div className="flex gap-2">
                      {reservation.status === "CONFIRMED" && (
                        <>
                          <UpdateReservationDialog
                            id={reservation.id}
                            trigger={
                              <Button variant="outline" size="sm">
                                <Edit className="h-4 w-4 mr-1" />
                                Edit
                              </Button>
                            }
                          />
                          {canCancel && (
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button variant="destructive" size="sm">
                                  <XCircle className="h-4 w-4 mr-1" />
                                  Cancel
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>
                                    Cancel Reservation
                                  </AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Are you sure you want to cancel your
                                    reservation for{" "}
                                    {format(
                                      new Date(reservation.reservationDate),
                                      "MMMM d, yyyy 'at' h:mm a",
                                    )}
                                    ? This action cannot be undone.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>
                                    No, keep it
                                  </AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() =>
                                      cancelReservation.mutate(reservation.id)
                                    }
                                    className="bg-red-600 hover:bg-red-700"
                                  >
                                    Yes, cancel reservation
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </ScrollArea>
    </>
  );
}
