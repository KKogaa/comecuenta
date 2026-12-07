import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "comecuenta · descuentos en restaurantes con tu cuenta sueldo",
  description: "Restaurantes en Perú con descuento para cuenta sueldo BCP (QORE) y Scotiabank.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-PE">
      <body className="antialiased">{children}</body>
    </html>
  );
}
