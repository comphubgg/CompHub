import type { Metadata } from 'next';
import { bereichsMeta } from '@/app/lib/bereichsmeta';

export const metadata: Metadata = bereichsMeta(
  'CompHub Cup #1',
  'The first official CompHub community cup: $100 prize pool, 5 games, the community votes the mode. Starts when @CompHub_gg reaches 500 followers on X - register now.',
);

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
