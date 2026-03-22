import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReservationForm } from "@/components/reservations/reservation-form";
import { MyReservationsList } from "@/components/reservations/my-reservations-list";
import { CheckAvailability } from "@/components/reservations/check-availability";

export default function ReservationsPage() {
  return (
    <div className="container mx-auto">
      <h1 className="text-3xl font-bold mb-6">My Reservations</h1>

      <Tabs defaultValue="upcoming" className="space-y-6">
        <TabsList className="grid w-full max-w-md grid-cols-3">
          <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
          <TabsTrigger value="new">New Reservation</TabsTrigger>
          <TabsTrigger value="availability">Check Availability</TabsTrigger>
        </TabsList>

        <TabsContent value="upcoming">
          <MyReservationsList />
        </TabsContent>

        <TabsContent value="new">
          <ReservationForm />
        </TabsContent>

        <TabsContent value="availability">
          <CheckAvailability />
        </TabsContent>
      </Tabs>
    </div>
  );
}
