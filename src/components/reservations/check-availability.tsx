"use client";

import { useState } from "react";
import { format } from "date-fns";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarIcon, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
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
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CheckAvailabilityInput, checkAvailabilitySchema } from "@/schemas";
import { useAvailableTables } from "@/hooks/useReservations";

const timeSlots = [
  "11:00",
  "11:30",
  "12:00",
  "12:30",
  "13:00",
  "13:30",
  "14:00",
  "17:00",
  "17:30",
  "18:00",
  "18:30",
  "19:00",
  "19:30",
  "20:00",
];

export function CheckAvailability() {
  const [selectedDate, setSelectedDate] = useState<Date>();

  const form = useForm<CheckAvailabilityInput>({
    resolver: zodResolver(checkAvailabilitySchema),
    defaultValues: {
      partySize: 2,
    },
  });

  const date = form.watch("date");
  const timeSlot = form.watch("timeSlot");
  const partySize = form.watch("partySize");

  // Now this works correctly because enabled is handled inside the hook
  const { data, isLoading } = useAvailableTables({
    date,
    timeSlot,
    partySize,
  });

  const onSubmit = (data: CheckAvailabilityInput) => {
    // Form is submitted automatically when fields change
  };

  const isAvailable = data?.data.totalAvailable ?? 0 > 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Check Table Availability</CardTitle>
        <CardDescription>
          Find available tables for your preferred date and time
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            {/* Date Field */}
            <FormField
              control={form.control}
              name="date"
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
                            setSelectedDate(date);
                          }
                        }}
                        disabled={(date) => date < new Date()}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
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
                    onValueChange={field.onChange}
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
                    <input
                      type="number"
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      {...field}
                      onChange={(e) => field.onChange(parseInt(e.target.value))}
                      min={1}
                      max={20}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Results */}
            {date && timeSlot && partySize && (
              <div className="space-y-4">
                {isLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-8 w-8 animate-spin" />
                  </div>
                ) : (
                  <>
                    <div
                      className={`p-4 rounded-lg ${isAvailable ? "bg-green-50 dark:bg-green-950" : "bg-red-50 dark:bg-red-950"}`}
                    >
                      <p className="text-center font-semibold">
                        {isAvailable
                          ? `✓ ${data?.data.totalAvailable} table(s) available`
                          : "✗ No tables available for this time slot"}
                      </p>
                    </div>

                    {isAvailable &&
                      data?.data.combinations &&
                      data.data.combinations.length > 0 && (
                        <div className="space-y-3">
                          <h3 className="font-semibold">
                            Suggested Table Combinations:
                          </h3>
                          <ScrollArea className="h-[300px]">
                            <div className="space-y-2">
                              {data.data.combinations
                                .slice(0, 5)
                                .map((combo, index) => (
                                  <Card key={index}>
                                    <CardContent className="p-4">
                                      <div className="flex justify-between items-center">
                                        <div>
                                          <p className="font-medium">
                                            {combo.numberOfTables} Table(s)
                                          </p>
                                          <p className="text-sm text-muted-foreground">
                                            Tables:{" "}
                                            {combo.tables
                                              .map((t) => t.tableNumber)
                                              .join(", ")}
                                          </p>
                                          <p className="text-sm text-muted-foreground">
                                            Total Capacity:{" "}
                                            {combo.totalCapacity} people
                                          </p>
                                        </div>
                                        <Badge variant="outline">
                                          Capacity: {combo.totalCapacity}
                                        </Badge>
                                      </div>
                                    </CardContent>
                                  </Card>
                                ))}
                            </div>
                          </ScrollArea>
                        </div>
                      )}
                  </>
                )}
              </div>
            )}
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
