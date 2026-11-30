import { useState } from "react";

export function useActivationCount(active: boolean) {
  const [prevActive, setPrevActive] = useState(active);
  const [count, setCount] = useState(0);
  if (prevActive !== active) {
    setPrevActive(active);
    if (active) setCount(count + 1);
  }
  return count;
}
