import type { MetadataRoute } from "next";

/** Lets phones and computers install DocuNexa as an app that opens the workspace. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: "DocuNexa",
    short_name: "DocuNexa",
    description: "Get the data you need out of your documents.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#0e1015",
    theme_color: "#0e1015",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
