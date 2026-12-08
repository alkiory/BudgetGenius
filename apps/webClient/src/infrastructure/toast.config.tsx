import { Toaster } from "react-hot-toast";

export default function ToastConfig() {
  return (
    <Toaster
      position="top-center"
      reverseOrder={false}
      gutter={8}
      containerClassName=""
      containerStyle={{}}
      toastOptions={{
        className: "text-sm font-medium",
        duration: 5000,
        removeDelay: 1000,
        // CSS variables keep the native react-hot-toast bars (eg. imports,
        // downloads, backoffice) on the same surface as the app and let them
        // follow the theme without a second React state.
        style: {
          background: "rgb(var(--card) / 0.94)",
          color: "rgb(var(--card-foreground))",
          border: "1px solid rgb(var(--border) / 0.9)",
          borderRadius: "14px",
          boxShadow: "0 24px 60px -32px rgb(0 0 0 / 0.55)",
          backdropFilter: "blur(18px)",
        },
        success: {
          duration: 3000,
          iconTheme: {
            primary: "green",
            secondary: "white",
          },
        },
        error: {
          iconTheme: {
            primary: "red",
            secondary: "white",
          },
        },
      }}
    />
  );
}
