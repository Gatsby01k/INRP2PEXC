import { groupDigits, groupRupees } from '@inrp2p/ui/format';

/**
 * A message keeps the figures it was written with: raw at first ("₹10200000.00", "5000.000000 USDT"), then rupees in
 * thousands ("₹10,200,000"). They are shown the way every other figure in the workspace is (D-11); the stored text is
 * not touched, and a rate ("₹102.00") is left as it is.
 */
export function readable(body: string): string {
  return body
    .replace(/₹(\d[\d,]*\d)(?:\.(\d{2}))?(?!\d)/g, (text: string, figure: string, paise?: string) => {
      const digits = figure.replace(/,/g, '');
      if (digits.length < 4) return text;
      const raw = digits === figure;
      return `₹${groupRupees(digits)}${paise && !(raw && paise === '00') ? `.${paise}` : ''}`;
    })
    .replace(/(?<![\d,.])(\d+)\.(\d{6}) USDT/g, (_, whole: string, fraction: string) => {
      const kept = fraction.replace(/0+$/, '');
      return `${groupDigits(whole)}${kept ? `.${kept}` : ''} USDT`;
    });
}
