// AC-08.3: the delete button stays disabled until the user types this word.
export const DELETE_CONFIRMATION = "DELETE";

export function canConfirmDeletion(typed: string): boolean {
  return typed === DELETE_CONFIRMATION;
}
