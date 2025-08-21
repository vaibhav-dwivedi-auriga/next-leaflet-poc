// hooks/useInjectSprite.ts
import { useEffect } from "react";

export function useInjectSprite(path: string) {
  useEffect(() => {
    (async () => {
      const res = await fetch(path);
      const text = await res.text();
      const div = document.createElement("div");
      div.style.position = "absolute";
      div.style.width = "0";
      div.style.height = "0";
      div.style.overflow = "hidden";
      div.innerHTML = text;
      document.body.prepend(div);
    })();
  }, [path]);
}
