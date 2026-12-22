/** Window event that opens the help chat from anywhere (sidebar card, search box, home page). */
export const OPEN_HELP_EVENT = 'meena:open-help'

export function openHelpChat() {
  window.dispatchEvent(new Event(OPEN_HELP_EVENT))
}
