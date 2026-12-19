"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

export default function TechniciansDirectoryFilters({
  city,
  nearby,
  search,
}: {
  city?: string;
  nearby?: boolean;
  search?: string;
}) {
  const router = useRouter();
  const [cities, setCities] = useState<string[]>([]);
  const [cityValue, setCityValue] = useState(city || "");
  const [searchValue, setSearchValue] = useState(search || "");
  const [nearbyValue, setNearbyValue] = useState(Boolean(nearby));

  useEffect(() => {
    fetch("/api/cities")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.cities)) setCities(data.cities);
      })
      .catch(() => {});
  }, []);

  function apply(e?: FormEvent) {
    e?.preventDefault();
    const params = new URLSearchParams();
    if (cityValue.trim()) params.set("city", cityValue.trim());
    if (nearbyValue && cityValue.trim()) params.set("nearby", "1");
    if (searchValue.trim()) params.set("q", searchValue.trim());
    const qs = params.toString();
    router.push(qs ? `/technicians?${qs}` : "/technicians");
  }

  return (
    <form
      onSubmit={apply}
      className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_12rem_auto_auto]"
    >
      <Input
        value={searchValue}
        onChange={(e) => setSearchValue(e.target.value)}
        placeholder="Search technicians by name"
        aria-label="Search technicians"
      />
      <Select
        value={cityValue}
        onChange={(e) => setCityValue(e.target.value)}
        aria-label="Filter by city"
      >
        <option value="">All cities</option>
        {cities.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
        {cityValue && !cities.includes(cityValue) ? (
          <option value={cityValue}>{cityValue}</option>
        ) : null}
      </Select>
      <label className="flex items-center gap-2 text-sm text-[var(--ink-secondary)]">
        <input
          type="checkbox"
          checked={nearbyValue}
          onChange={(e) => setNearbyValue(e.target.checked)}
          disabled={!cityValue}
        />
        Nearby cities
      </label>
      <Button type="submit">Search</Button>
    </form>
  );
}
