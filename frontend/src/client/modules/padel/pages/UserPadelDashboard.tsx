import { CalendarDays, ClipboardList } from 'lucide-react';
import { Link } from 'react-router-dom';

const options = [
    { title: 'Weekly slots', description: 'View available slots', icon: CalendarDays, to: '/padel/slots' },
    { title: 'Bookings', description: 'Manage your bookings', icon: ClipboardList, to: '/padel/booking' },
];

export const UserPadelDashboard = () => (
    <section className="mt-8">
        <div className="mb-4 border-l-4 border-accent pl-4">
            <h1 className="text-lg font-black text-primary uppercase tracking-tighter">Padel</h1>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-4 mt-6">
            {options.map(({ title, description, icon: Icon, to }) => (
                <Link
                    key={to}
                    to={to}
                    className="group flex flex-col items-center justify-center p-4 h-32 rounded-3xl border border-gray-100 bg-white shadow-sm hover:shadow-md hover:border-primary/20 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-primary/20 active:scale-[0.98]"
                >
                    <div className="w-12 h-12 rounded-2xl flex items-center justify-center mb-3 bg-gray-50 text-gray-600 group-hover:bg-gray-100 transition-colors duration-300">
                        <Icon className="w-6 h-6" />
                    </div>
                    <div className="text-center">
                        <p className="text-sm font-semibold text-gray-900 group-hover:text-primary transition-colors">{title}</p>
                        <p className="text-[10px] text-gray-500 mt-0.5">{description}</p>
                    </div>
                </Link>
            ))}
        </div>
    </section>
);
