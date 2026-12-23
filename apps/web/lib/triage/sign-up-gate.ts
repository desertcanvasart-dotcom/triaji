/** The sign-up form appears on the patient's third message. */
const GATE_AT = 3;

interface Answer {
  isEmergency: boolean;
  recommendation?: { urgencyLevel?: string | null };
}

/**
 * Whether an answer waits behind the sign-up form. It is decided only after
 * the message was checked: an emergency is never held back.
 */
export function waitsForSignUp(answer: Answer, patientMessages: number, gatePassed: boolean): boolean {
  if (answer.isEmergency || answer.recommendation?.urgencyLevel === 'emergency') return false;
  return patientMessages >= GATE_AT && !gatePassed;
}
