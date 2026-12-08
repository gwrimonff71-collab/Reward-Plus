import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { ErrorBoundary } from '../shared/ErrorBoundary';
import { UserApp } from './UserApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <UserApp />
    </ErrorBoundary>
  </StrictMode>
);
