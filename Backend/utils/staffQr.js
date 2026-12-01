import QRCode from "../vendor/staff-qr/index.js";
import levels from "../vendor/staff-qr/QRErrorCorrectLevel.js";
export const qrMatrix = (uri) => {
  const qr = new QRCode(-1, levels.M);
  qr.addData(uri);
  qr.make();
  return qr.modules.map((row) => row.map(Boolean));
};
