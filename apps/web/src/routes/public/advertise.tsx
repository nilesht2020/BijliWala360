import { BadgeCheck, CalendarRange, CreditCard, LineChart, Megaphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { APP_NAME } from '@bijliwala/contracts';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@/components/ui/primitives';
import { usePublicAdPackages } from '@/features/advertising/api';
import { packagePriceLabel, placementName } from '@/features/advertising/components';
import { formatMoney } from '@/lib/format';

const STEPS = [
  {
    icon: BadgeCheck,
    title: 'Register your business',
    text: 'Sign up with your mobile number and tell us what you sell. Our team approves new advertisers.',
  },
  {
    icon: CalendarRange,
    title: 'Book your placements',
    text: 'Pick a package, the pages and dates for your banner, and the states and devices to reach.',
  },
  {
    icon: CreditCard,
    title: 'Get approved and pay',
    text: 'We check every ad. Once approved, pay online and get a GST invoice straight away.',
  },
  {
    icon: LineChart,
    title: 'Track results',
    text: 'Your ad goes live on its start date. See views, clicks and spend in your dashboard.',
  },
];

/** "Advertise With Us" (requirement document §10, FR-ADV-01): how it works and the live price list. */
export default function AdvertisePage() {
  const packages = usePublicAdPackages();
  return (
    <section className="container max-w-5xl py-14">
      <div className="flex items-center gap-2 text-primary">
        <Megaphone className="size-5" aria-hidden />
        <span className="text-sm font-semibold uppercase tracking-wide">Advertise with us</span>
      </div>
      <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
        Reach businesses and skilled trades across India on {APP_NAME}
      </h1>
      <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
        Electrical, solar, HVAC and building brands advertise to the companies that hire through us and the
        professionals who work on their sites.
      </p>
      <div className="mt-6">
        <Button asChild size="lg">
          <Link to="/login?as=ADVERTISER">Start advertising</Link>
        </Button>
      </div>

      <h2 className="mt-14 text-2xl font-semibold tracking-tight">How it works</h2>
      <ol className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <Card className="h-full">
              <CardHeader>
                <div className="mb-2 flex size-10 items-center justify-center rounded-xl bg-accent text-primary">
                  <s.icon className="size-5" aria-hidden />
                </div>
                <CardTitle className="text-base">
                  {i + 1}. {s.title}
                </CardTitle>
                <CardDescription>{s.text}</CardDescription>
              </CardHeader>
            </Card>
          </li>
        ))}
      </ol>

      <h2 className="mt-14 text-2xl font-semibold tracking-tight">Packages</h2>
      <p className="mt-1 text-muted-foreground">Prices are before GST.</p>
      {packages.isLoading ? (
        <Skeleton className="mt-5 h-40 w-full" />
      ) : (packages.data ?? []).length === 0 ? (
        <p className="mt-5 text-muted-foreground">
          New packages are coming soon. Register now and we will let you know.
        </p>
      ) : (
        <div className="mt-5 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {packages.data!.map((p) => (
            <Card key={p.id}>
              <CardHeader>
                <CardTitle className="text-lg">{p.name}</CardTitle>
                <CardDescription className="text-base font-medium text-foreground">
                  {packagePriceLabel(p)}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-sm">
                {p.description && <p>{p.description}</p>}
                <p className="text-muted-foreground">{p.placementIds.map(placementName).join(' · ')}</p>
                {p.minBudgetPaise ? (
                  <p className="text-muted-foreground">Minimum budget {formatMoney(p.minBudgetPaise)}</p>
                ) : null}
                {p.exclusive && <p className="font-medium">Exclusive: no other advertiser on your days.</p>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
