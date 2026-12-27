import { qrDataUrl } from "@/components/QR";

/** One code as a picture to send or save: the place's name, the table or room, the code, and what to do with it. Drawn at
 *  1080 × 1440, black on white, so a printing shop can use it as it is. */
export async function qrPicture({ url, title, property, say }: { url: string; title: string; property: string; say: string }): Promise<Blob> {
  const W = 1080, H = 1440, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"); if (!g) throw new Error("no canvas");
  const face = getComputedStyle(document.querySelector("h1") ?? document.body).fontFamily, body = getComputedStyle(document.body).fontFamily;
  const line = (text: string, y: number, size: number, weight: number, family: string) => {
    let s = size; do { g.font = `${weight} ${s}px ${family}`; s -= 4; } while (g.measureText(text).width > W - 140 && s > 24);
    g.fillText(text, W / 2, y);
  };
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = "#10201a"; g.textAlign = "center"; g.textBaseline = "alphabetic";
  line(property, 130, 46, 600, body); line(title, 270, 128, 500, face);
  const img = new Image(); img.src = await qrDataUrl(url, 860); await img.decode();
  g.drawImage(img, (W - 860) / 2, 330, 860, 860);
  line(say, 1300, 50, 700, body);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("no picture"))), "image/png"));
}
