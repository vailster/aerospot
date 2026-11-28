// Small geometry helper shared by the diagram and data checks.

const DEG = Math.PI / 180;

/** Project [lat, lon] to local x (east) / y (north) kilometres around an origin. */
export function toLocalKm([lat, lon], [lat0, lon0]) {
  return {
    x: (lon - lon0) * 111.32 * Math.cos(lat0 * DEG),
    y: (lat - lat0) * 110.57,
  };
}
