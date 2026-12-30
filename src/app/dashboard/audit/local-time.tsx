"use client";

import { useEffect, useState } from "react";
import { formatAuditTime } from "@/lib/audit";

// Shows an audit time in the reader's own time zone. The server doesn't know that zone, so it
// renders UTC first and the browser swaps in local time once the page has loaded.
export function LocalTime({ iso }: { iso: string }) {
  const [text, setText] = useState(() => `${formatAuditTime(iso, "UTC")} UTC`);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the local zone is only known in the browser
    setText(formatAuditTime(iso));
  }, [iso]);
  return (
    <time dateTime={iso} title={iso} className="whitespace-nowrap">
      {text}
    </time>
  );
}
