'use client';

import { createContext, useContext } from 'react';
import type { DealWords } from '../../../content/window/deal.ts';
import type { DealActs } from './acts.ts';
import type { DealFacts } from './facts.ts';
import type { Moment } from './moment.ts';

/** What every part of a deal's slip is given: the deal, its words, and what may be done on it. */
export interface Deal {
  readonly f: DealFacts;
  readonly x: DealWords;
  readonly moment: Moment;
  readonly acts: DealActs;
  /** This person may act for the account; a viewer sees everything and presses nothing. */
  readonly canAct: boolean;
  /** The server's clock, carried on. */
  readonly now: number;
  /** The server's clock when the page was opened: a line later than this is news, and is printed as one looks. */
  readonly since: number;
  /** Something the person should still read after the slip under it has changed. */
  readonly onNotice: (words: string) => void;
}

const DealContext = createContext<Deal | null>(null);
export const DealProvider = DealContext.Provider;

export function useDeal(): Deal {
  const deal = useContext(DealContext);
  if (!deal) throw new Error('a part of a deal is drawn outside it');
  return deal;
}
