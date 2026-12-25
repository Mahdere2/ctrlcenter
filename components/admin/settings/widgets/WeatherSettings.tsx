"use client";

import { Card, Hint, NumberField, SelectField, ToggleRow, fieldLabelClasses } from "../../ui";
import CitySearch from "../../CitySearch";
import type { SettingsDraft } from "../useSettingsDraft";
import { weatherPlace } from "@/lib/schema/widgets";

// The Weather card on Admin → General (#285; there since #588): the site's
// location and units, which every weather widget and header card reads.
export default function WeatherSettings({ d }: { d: SettingsDraft }) {
  const { settings, setSettings } = d;
  return (
    <Card
      title="Weather"
      toggle={{
        checked: settings.weather.enabled,
        onChange: (enabled) =>
          setSettings({
            ...settings,
            weather: { ...settings.weather, enabled },
          }),
      }}
    >
      <div className="flex flex-col gap-1.5">
        <span className={fieldLabelClasses}>Default location</span>
        <CitySearch
          label="Default location"
          // The settings save themselves, so a picked city is no draft
          // that a load of the page would lose.
          savedOnPick
          // The city's name goes with it, so the weather says where it's
          // for (#741).
          onSelect={(latitude, longitude, place) =>
            setSettings({
              ...settings,
              weather: { ...settings.weather, latitude, longitude, place },
            })
          }
          // The site's default time zone, in the General card (#684).
          zone={{ current: settings.timezone, onUse: (timezone) => setSettings({ ...settings, timezone }) }}
        />
        <Hint>
          {weatherPlace(settings.weather)
            ? `Now ${weatherPlace(settings.weather)}, shown with the weather. Search another city, or enter coordinates.`
            : "Search a city to set the coordinates, or enter them manually."}
        </Hint>
      </div>

      {/* Bounded like the settings PUT (weatherUpdateSchema), so a coordinate
          the server would reject can't be saved in the first place. One over
          the other on the narrowest phones, where beside each other the last
          digit of a longitude was cut (-87.6298 at 320px). */}
      <div className="grid gap-4 min-[22rem]:grid-cols-2">
        <NumberField
          label="Latitude"
          decimal
          min={-90}
          max={90}
          value={settings.weather.latitude}
          // A coordinate typed by hand is no longer the city's (#741).
          onChange={(latitude) =>
            setSettings({ ...settings, weather: { ...settings.weather, latitude, place: "" } })
          }
        />
        <NumberField
          label="Longitude"
          decimal
          min={-180}
          max={180}
          value={settings.weather.longitude}
          onChange={(longitude) =>
            setSettings({ ...settings, weather: { ...settings.weather, longitude, place: "" } })
          }
        />
      </div>

      <SelectField
        label="Units"
        value={settings.weather.units}
        onChange={(e) =>
          setSettings({
            ...settings,
            weather: {
              ...settings.weather,
              units: e.target.value as "imperial" | "metric",
            },
          })
        }
      >
        <option value="imperial">Imperial (°F)</option>
        <option value="metric">Metric (°C)</option>
      </SelectField>

      <ToggleRow
        label="Guess visitors' location from their IP address"
        hint="On a first visit, the visitor's browser asks ipwho.is for a rough location, so the weather starts out local. Off, everyone starts at the default location above until they set their own in Settings."
        checked={settings.weather.ipLocation}
        onChange={(ipLocation) =>
          setSettings({ ...settings, weather: { ...settings.weather, ipLocation } })
        }
      />
    </Card>
  );
}
