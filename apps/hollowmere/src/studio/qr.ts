// Pure: turns text into a QR code. The code is made in the browser (qrcode-generator, MIT): nothing about the
// link is sent to another site.
import qrcode from 'qrcode-generator';

/** Width of the empty border around the code, in modules. The QR standard asks for 4. */
export const QUIET_ZONE = 4;

/**
 * @param text What the code holds, for example a share link.
 * @returns Rows of modules, true for a dark one. Always a square.
 */
export function qrMatrix(text: string): boolean[][] {
  // Type 0 picks the smallest version that fits. Level M repairs about 15 percent damage.
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => code.isDark(row, column)));
}

/**
 * One SVG path for all dark modules: each run of dark modules in a row is one rectangle. The coordinates
 * include the quiet zone, so draw it in a viewBox of `matrix.length + 2 * QUIET_ZONE`.
 *
 * @param matrix From `qrMatrix`.
 */
export function qrPathData(matrix: readonly (readonly boolean[])[]): string {
  const parts: string[] = [];
  matrix.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < row.length && row[x]) x += 1;
      parts.push(`M${start + QUIET_ZONE} ${y + QUIET_ZONE}h${x - start}v1h-${x - start}z`);
    }
  });
  return parts.join('');
}
