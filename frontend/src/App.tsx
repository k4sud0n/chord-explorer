import { Routes, Route, useLocation } from "react-router-dom";
import { useEffect } from "react";
import HomePage from "./pages/HomePage";
import SongPage from "./pages/SongPage";
import ErrorBoundary from "./components/ErrorBoundary";

// SongPage 진입 시 최상단으로, 뒤로가기는 브라우저가 복원
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname.startsWith("/song/")) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <div className="min-h-screen bg-surface">
      <ScrollToTop />
      <ErrorBoundary>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/song/:id" element={<SongPage />} />
        </Routes>
      </ErrorBoundary>
    </div>
  );
}
