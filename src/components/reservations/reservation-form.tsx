"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import {
  CalendarIcon,
  Loader2,
  AlertTriangle,
  CheckCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CreateReservationInput, createReservationSchema } from "@/schemas";
import {
  useAvailableTables,
  useCreateReservation,
} from "@/hooks/useReservations";

const timeSlots = [
  "11:00",
  "11:30",
  "12:00",
  "12:30",
  "13:00",
  "13:30",
  "14:00",
  "14:30",
  "17:00",
  "17:30",
  "18:00",
  "18:30",
  "19:00",
  "19:30",
  "20:00",
  "20:30",
];

export function ReservationForm() {
  const [date, setDate] = useState<Date>();
  const [showAvailabilityDetails, setShowAvailabilityDetails] = useState(false);

  const form = useForm<CreateReservationInput>({
    resolver: zodResolver(createReservationSchema),
    defaultValues: {
      partySize: 2,
      specialRequests: "",
    },
  });

  const selectedDate = form.watch("reservationDate");
  const selectedTimeSlot = form.watch("timeSlot");
  const partySize = form.watch("partySize");

  const { data: availability, isLoading: checkingAvailability } =
    useAvailableTables(
      {
        date: selectedDate || "",
        timeSlot: selectedTimeSlot,
        partySize,
      },
      {
        enabled: !!(selectedDate && selectedTimeSlot && partySize),
      },
    );

  const createReservation = useCreateReservation();

  const onSubmit = (data: CreateReservationInput) => {
    const reservationDateTime = `${data.reservationDate}T${data.timeSlot}:00`;

    createReservation.mutate({
      reservationDate: reservationDateTime,
      partySize: data.partySize,
      specialRequests: data.specialRequests,
    });

    form.reset();
    setDate(undefined);
    setShowAvailabilityDetails(false);
  };

  const isAvailable = availability?.data.totalAvailable ?? 0 > 0;

  return (
    <Card className="w-full max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle>Make a Reservation</CardTitle>
        <CardDescription>
          Reserve your table for an unforgettable dining experience
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            {/* Date Field */}
            <FormField
              control={form.control}
              name="reservationDate"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Select Date</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant={"outline"}
                          className={cn(
                            "w-full pl-3 text-left font-normal",
                            !field.value && "text-muted-foreground",
                          )}
                        >
                          {field.value ? (
                            format(new Date(field.value), "PPP")
                          ) : (
                            <span>Pick a date</span>
                          )}
                          <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={
                          field.value ? new Date(field.value) : undefined
                        }
                        onSelect={(date) => {
                          if (date) {
                            field.onChange(format(date, "yyyy-MM-dd"));
                            setDate(date);
                            setShowAvailabilityDetails(false);
                          }
                        }}
                        disabled={(date) => date < new Date()}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                  <FormDescription>
                    Choose a date for your reservation
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Time Slot Field */}
            <FormField
              control={form.control}
              name="timeSlot"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Time Slot</FormLabel>
                  <Select
                    onValueChange={(value) => {
                      field.onChange(value);
                      setShowAvailabilityDetails(false);
                    }}
                    defaultValue={field.value}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a time slot" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {timeSlots.map((slot) => (
                        <SelectItem key={slot} value={slot}>
                          {new Date(`2000-01-01T${slot}:00`).toLocaleTimeString(
                            [],
                            {
                              hour: "numeric",
                              minute: "2-digit",
                              hour12: true,
                            },
                          )}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>Choose your preferred time</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Party Size Field */}
            <FormField
              control={form.control}
              name="partySize"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Party Size</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      placeholder="Number of guests"
                      {...field}
                      onChange={(e) => {
                        field.onChange(parseInt(e.target.value));
                        setShowAvailabilityDetails(false);
                      }}
                    />
                  </FormControl>
                  <FormDescription>
                    How many people will be dining?
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Enhanced Availability Check */}
            {selectedDate && selectedTimeSlot && partySize && (
              <>
                {checkingAvailability ? (
                  <Alert>
                    <AlertDescription className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Checking availability for{" "}
                      {format(
                        new Date(`${selectedDate}T${selectedTimeSlot}`),
                        "PPP 'at' h:mm a",
                      )}
                      ...
                    </AlertDescription>
                  </Alert>
                ) : isAvailable ? (
                  <>
                    <Alert
                      variant="default"
                      className="border-green-500 bg-green-50 dark:bg-green-950 cursor-pointer"
                      onClick={() =>
                        setShowAvailabilityDetails(!showAvailabilityDetails)
                      }
                    >
                      <AlertDescription>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <CheckCircle className="h-4 w-4 text-green-600 dark:text-green-400" />
                            <span className="font-semibold text-green-700 dark:text-green-300">
                              ✓ {availability?.data.totalAvailable} table(s)
                              available for {partySize} people
                            </span>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-xs"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();

                              setShowAvailabilityDetails(
                                !showAvailabilityDetails,
                              );
                            }}
                          >
                            {showAvailabilityDetails
                              ? "Hide details"
                              : "Show details"}
                          </Button>
                        </div>
                      </AlertDescription>
                    </Alert>

                    {/* Availability Details */}
                    {showAvailabilityDetails &&
                      availability?.data.combinations && (
                        <div className="space-y-3 animate-in slide-in-from-top-2 duration-200">
                          <div className="space-y-2">
                            <p className="text-sm font-medium">
                              Available table combinations:
                            </p>
                            <ScrollArea className="h-[250px]">
                              <div className="space-y-2 pr-4">
                                {availability.data.combinations
                                  .slice(0, 5)
                                  .map((combo, idx) => (
                                    <Card
                                      key={idx}
                                      className="p-3 hover:bg-muted/50 transition-colors"
                                    >
                                      <div className="flex justify-between items-start">
                                        <div className="space-y-1">
                                          <p className="text-sm font-medium">
                                            Tables:{" "}
                                            {combo.tables
                                              .map((t) => t.tableNumber)
                                              .join(", ")}
                                          </p>
                                          <div className="flex flex-wrap gap-1">
                                            {combo.tables.map((table) => (
                                              <Badge
                                                key={table.tableNumber}
                                                variant="outline"
                                                className="text-xs"
                                              >
                                                Table {table.tableNumber} (Cap:{" "}
                                                {table.capacity})
                                              </Badge>
                                            ))}
                                          </div>
                                          <p className="text-xs text-muted-foreground">
                                            Total Capacity:{" "}
                                            {combo.totalCapacity} people
                                          </p>
                                        </div>
                                        <Badge
                                          variant="secondary"
                                          className="ml-2"
                                        >
                                          {combo.numberOfTables} table
                                          {combo.numberOfTables > 1 ? "s" : ""}
                                        </Badge>
                                      </div>
                                    </Card>
                                  ))}
                              </div>
                            </ScrollArea>
                            {availability.data.combinations.length > 5 && (
                              <p className="text-xs text-muted-foreground text-center">
                                And {availability.data.combinations.length - 5}{" "}
                                more combinations...
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                  </>
                ) : (
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription>
                      <div className="space-y-2">
                        <p className="font-semibold">
                          No tables available for {partySize} people at{" "}
                          {format(
                            new Date(`${selectedDate}T${selectedTimeSlot}`),
                            "h:mm a",
                          )}
                        </p>
                        <p className="text-sm">
                          Please try a different time or date.
                        </p>
                        {availability?.data.availableTables && (
                          <div className="mt-2">
                            <p className="text-sm font-medium mb-1">
                              Available tables at this time:
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {availability.data.availableTables
                                .slice(0, 5)
                                .map((table) => (
                                  <Badge
                                    key={table.tableNumber}
                                    variant="outline"
                                  >
                                    Table {table.tableNumber} (Cap:{" "}
                                    {table.capacity})
                                  </Badge>
                                ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </AlertDescription>
                  </Alert>
                )}
              </>
            )}

            {/* Special Requests Field */}
            <FormField
              control={form.control}
              name="specialRequests"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Special Requests</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Any special requests? (e.g., window seat, allergies, etc.)"
                      className="resize-none"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    We'll do our best to accommodate your requests
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button
              type="submit"
              className="w-full"
              disabled={
                createReservation.isPending ||
                ((selectedDate &&
                  selectedTimeSlot &&
                  partySize &&
                  !isAvailable) as boolean)
              }
            >
              {createReservation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating Reservation...
                </>
              ) : (
                "Reserve Table"
              )}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
