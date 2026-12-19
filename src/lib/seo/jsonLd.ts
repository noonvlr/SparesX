/** Serialise JSON-LD without allowing `</script>` breakouts from user text. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
