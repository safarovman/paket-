"use client";
import { useEffect, useState } from "react";

/** 0.1 aniqlikdagi son kiritish (jeton uchun): "12", "12.5", "0,3" */
export default function DecInput({ value, onChange, className, disabled, placeholder }: {
  value: number; onChange: (n: number) => void; className?: string; disabled?: boolean; placeholder?: string;
}) {
  const [t, setT] = useState(value ? String(value) : "");
  useEffect(() => { if ((Number(t) || 0) !== value) setT(value ? String(value) : ""); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input className={className} inputMode="decimal" disabled={disabled} placeholder={placeholder} value={t}
      onChange={e => {
        const s = (e.target.value.replace(",", ".").replace(/[^\d.]/g, "").match(/^\d*(\.\d?)?/) ?? [""])[0];
        setT(s); onChange(Number(s) || 0);
      }} />
  );
}
