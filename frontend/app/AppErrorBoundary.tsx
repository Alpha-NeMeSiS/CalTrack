// Dernier filet de sécurité de l'application (audit A-03).
//
// En React, une erreur levée pendant le rendu démonte tout l'arbre : sans ce
// composant, l'utilisateur voit une page entièrement blanche, sans message ni
// bouton. Sur une application installée sur téléphone (PWA), elle paraît alors
// cassée définitivement.
//
// Ce composant doit rester une classe : React n'offre pas d'équivalent en
// composant fonction pour componentDidCatch / getDerivedStateFromError.
import { Component, ErrorInfo, ReactNode } from 'react';
import { Button } from '../shared/ui/Button';
import { isStaleBuildError } from './staleBuild';
import { reportError } from './errorReport';

interface Props {
  children: ReactNode;
  /** Appelé quand une erreur est rattrapée (tests) */
  onError?: (error: Error, info: ErrorInfo) => void;
}

interface State {
  hasError: boolean;
  /** Écran d'une ancienne version introuvable après une mise en ligne (audit B-03) */
  staleBuild: boolean;
}

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, staleBuild: false };

  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, staleBuild: isStaleBuildError(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erreur non rattrapée :', error, info.componentStack);
    // Rapport anonyme en production (audit B-10). Pas pour un écran d'une
    // ancienne version après une mise en ligne : ce n'est pas une panne (B-03).
    if (!isStaleBuildError(error)) void reportError(error, info.componentStack);
    this.props.onError?.(error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    // Après une mise en ligne, ce n'est pas une panne : il suffit de recharger
    const { title, message } = this.state.staleBuild
      ? {
          title: 'Une nouvelle version de CalTrack est disponible',
          message: 'CalTrack a été mis à jour pendant que la page était ouverte. Rechargez pour utiliser la nouvelle version.',
        }
      : {
          title: 'Une erreur est survenue',
          message:
            'Vos données sont intactes : elles sont enregistrées sur votre compte, pas dans cette page. Rechargez CalTrack pour continuer.',
        };

    return (
      <div
        role="alert"
        className="flex min-h-screen items-center justify-center bg-surface p-6 text-center"
      >
        <div className="max-w-md space-y-4">
          <h1 className="card-title">{title}</h1>
          <p className="text-muted">{message}</p>
          <Button onClick={() => window.location.reload()}>Recharger CalTrack</Button>
        </div>
      </div>
    );
  }
}
