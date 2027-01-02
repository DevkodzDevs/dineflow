/** The error card while the server or its database is away (2027-01-01): ask every 15 s, and once it answers open the screen
 *  again. The card at the root replaces the app, so nothing there was sending the outbox: entries waited until the person
 *  opened another screen. It only opens the page again; the app sends the outbox itself, because the card does not know which
 *  outlet the device is in and a send from here could land in the wrong one. `spread` keeps every device from reloading in
 *  the same second. Returns a stop. */
export function whenBack(down: () => Promise<unknown>, back: () => void, every = 15000, spread = 3000): () => void {
  let gone = false, t: ReturnType<typeof setTimeout>;
  const ask = async () => {
    const still = await down().catch(() => true);
    if (gone) return;
    t = still ? setTimeout(ask, every) : setTimeout(back, Math.random() * spread);
  };
  t = setTimeout(ask, every);
  return () => { gone = true; clearTimeout(t); };
}
