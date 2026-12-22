import { useEffect, useRef } from 'react';
import { robotCues } from '../../(public)/_landing/robot/cues.ts';
import { type AssistantState, soundForTransition } from './model.ts';
import { playSound } from './sound.ts';

/**
 * What a page's state means beyond the page: the mood any robot on screen rests in while it lasts, and — when the
 * state changes while the page is open — the one sound that change deserves (`soundForTransition`). The first
 * state a page shows never sounds. The page itself says its state in its own words.
 */
export function useAssistantState(state: AssistantState): void {
  const previous = useRef<AssistantState | null>(null);
  useEffect(() => {
    robotCues.emit({ kind: 'mood', mood: state.mood });
  }, [state.mood]);
  useEffect(() => () => robotCues.emit({ kind: 'mood', mood: 'ready' }), []);
  useEffect(() => {
    const cue = soundForTransition(previous.current, state);
    previous.current = state;
    if (cue) playSound(cue);
  }, [state]);
}
