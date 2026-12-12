import { ImageResponse } from "next/og";

export const alt = "Shifat's Tales: Physics and Higher Mathematics coaching in Rangunia, Chattogram";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Default social card for every page that doesn't set its own image.
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "80px",
          background: "#010E62",
          color: "#FFFFFF",
        }}
      >
        <div style={{ display: "flex", fontSize: 30, color: "#FBB503", letterSpacing: 4, textTransform: "uppercase" }}>
          Academic &amp; Admission Care
        </div>
        <div style={{ display: "flex", fontSize: 104, fontWeight: 800, marginTop: 20 }}>
          Shifat&apos;s Tales
        </div>
        <div style={{ display: "flex", fontSize: 40, marginTop: 24, color: "#E7E0D2" }}>
          Physics &amp; Higher Mathematics for SSC, HSC and admission tests
        </div>
        <div style={{ display: "flex", fontSize: 30, marginTop: 48, color: "#FBB503" }}>
          Rangunia, Chattogram · shifatstales.com
        </div>
      </div>
    ),
    size
  );
}
