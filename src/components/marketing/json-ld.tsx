// Serialized JSON-LD script with safe HTML escaping (<, >, &) to avoid script breakout.
export function JsonLd({ data }: { data: Record<string, any> | Record<string, any>[] }) {
  const json = JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
