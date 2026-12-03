// Look at the FIRST BYTES of the file to find its real type.
// We never trust the type or name sent by the browser.
// Returns "application/pdf", "image/jpeg", "image/png", or null if not allowed.
export const detectFileType = (buffer) => {
  if (!buffer || buffer.length < 4) return null;

  // PDF starts with "%PDF"
  if (buffer.slice(0, 4).toString("latin1") === "%PDF") return "application/pdf";

  // PNG starts with 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return "image/png";
  }

  // JPG starts with FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";

  return null;
};

export const isAllowedFile = (buffer) => detectFileType(buffer) !== null;