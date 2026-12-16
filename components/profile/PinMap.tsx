"use client";

import { AdvancedMarker, APIProvider, Map, type MapMouseEvent } from "@vis.gl/react-google-maps";
import { MapPin } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

type Point = { lat: number; lng: number };

type PinMapProps = {
  apiKey: string | null;
  fake: boolean;
  initial: Point | null;
  label: string;
  onPin: (point: Point) => void;
};

const DEFAULT_CENTER: Point = { lat: 39.8283, lng: -98.5795 };

// AC-05.3: clicking the map drops the pin. Tests replace the Google canvas with a button that drops a fixed pin.
export function PinMap({ apiKey, fake, initial, label, onPin }: PinMapProps): ReactNode {
  const [pin, setPin] = useState<Point | null>(initial);

  if (fake || !apiKey) {
    return (
      <div className="flex h-48 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted text-sm text-muted-foreground">
        <p>{fake ? "Test map" : "The map is unavailable. Type the address instead."}</p>
        {fake ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const point = { lat: 40.7484, lng: -73.9857 };
              setPin(point);
              onPin(point);
            }}
          >
            <MapPin aria-hidden /> Drop pin
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey}>
      <div className="h-64 overflow-hidden rounded-lg border border-border">
        <Map
          aria-label={label}
          mapId="DEMO_MAP_ID"
          defaultCenter={pin ?? initial ?? DEFAULT_CENTER}
          defaultZoom={(pin ?? initial) ? 15 : 4}
          gestureHandling="cooperative"
          disableDefaultUI
          zoomControl
          onClick={(event: MapMouseEvent) => {
            const latLng = event.detail.latLng;
            if (!latLng) return;
            setPin(latLng);
            onPin(latLng);
          }}
        >
          {pin ? <AdvancedMarker position={pin} /> : null}
        </Map>
      </div>
    </APIProvider>
  );
}
