import type { VNode } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { WriteOp } from '../../core/src/repository';
import type { Deps, Snapshot } from '../../core/src/types';
import type { MailController, MailState } from '../mail/controller';
import { Button } from './components/Button';
import { CardSection } from './components/IndexCard';

export interface MailSectionProps {
  controller: MailController;
  // Accepted now and used by the suggestion UI later.
  data: Snapshot;
  deps: Deps;
  statusLabels?: Partial<Record<string, string>>;
  onApply(build: (d: Snapshot) => WriteOp[]): Promise<void>;
  onSavePage(): void;
}

export function MailSection(props: MailSectionProps): VNode | null {
  const [state, setState] = useState<MailState>(() => props.controller.state());

  useEffect(() => {
    const unsubscribe = props.controller.subscribe(setState);
    // A change between render and subscribe must not be missed.
    setState(props.controller.state());
    return unsubscribe;
  }, [props.controller]);

  if (state.status === 'locating' || state.status === 'not_mail') return null;

  const reading = state.status === 'read' ? state.reading : undefined;
  const subject = reading?.subject?.trim() || '(no subject)';
  const sender =
    reading?.senderName?.trim() ||
    reading?.senderAddress?.trim() ||
    'unknown sender';

  return (
    <CardSection title="Check this email">
      <div class="popup-told">
        <p>Countersign reads the open message only when you press Check.</p>
        <div class="popup-actions">
          <Button
            variant="primary"
            disabled={state.status === 'reading'}
            onClick={() => void props.controller.readMail()}
          >
            Check
          </Button>
        </div>
        {state.status === 'reading' ? (
          <p role="status">Reading this email…</p>
        ) : null}
        {state.status === 'unreadable' ? (
          <p class="field-error" role="alert">
            Couldn't read this email. Open a message, or select its text, and
            press Check again.
          </p>
        ) : null}
        {reading !== undefined ? (
          <>
            <p>{`Read: "${subject}" from ${sender}`}</p>
            {reading.text === undefined || reading.text === '' ? (
              <p>
                The message text could not be read. Select it and press Check
                again.
              </p>
            ) : null}
          </>
        ) : null}
        <div class="popup-actions">
          <Button variant="link" onClick={() => props.onSavePage()}>
            Save a job from this page instead
          </Button>
        </div>
      </div>
    </CardSection>
  );
}
