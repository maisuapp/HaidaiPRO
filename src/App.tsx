import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { HaidaiProvider } from './store/useHaidaiStore';
import { AuthGate } from './components/AuthGate';
import { Layout } from './components/Layout';
import { HojePage } from './pages/HojePage';
import { EscalaPage } from './pages/EscalaPage';
import { FaltasPage } from './pages/FaltasPage';
import { CoberturaPage } from './pages/CoberturaPage';
import { BalancoPage } from './pages/BalancoPage';
import { TurnosPage } from './pages/TurnosPage';
import { PdfPage } from './pages/PdfPage';
import { CadastrosPage } from './pages/CadastrosPage';

export function App() {
  return (
    <HashRouter>
      <HaidaiProvider>
        <AuthGate>
          <Layout>
            <Routes>
              <Route path="/" element={<Navigate to="/hoje" replace />} />
              <Route path="/hoje" element={<HojePage />} />
              <Route path="/escala" element={<EscalaPage />} />
              <Route path="/faltas" element={<FaltasPage />} />
              <Route path="/cobertura" element={<CoberturaPage />} />
              <Route path="/balanco" element={<BalancoPage />} />
              <Route path="/turnos" element={<TurnosPage />} />
              <Route path="/pdf" element={<PdfPage />} />
              <Route path="/cadastros" element={<CadastrosPage />} />
              <Route path="*" element={<Navigate to="/hoje" replace />} />
            </Routes>
          </Layout>
        </AuthGate>
      </HaidaiProvider>
    </HashRouter>
  );
}

export default App;
