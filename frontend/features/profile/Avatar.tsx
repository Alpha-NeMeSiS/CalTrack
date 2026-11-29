// Avatar : photo de profil, sinon initiales sur fond vert foncé (contraste AA).
import { useState } from 'react';
import { getInitials, IdentityLike } from './identity';
import { useProfilePhotoUrl } from './useProfilePhotoUrl';

interface AvatarProps {
  identity: IdentityLike & { profile_picture_url?: string | null };
  /** Classes de taille et de texte, ex. « h-9 w-9 text-sm » */
  className?: string;
}

export function Avatar({ identity, className = 'h-9 w-9 text-sm' }: AvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  // La photo est désignée par son chemin dans le stockage : il faut une URL
  // signée pour l'afficher (audit A-02). null tant qu'elle n'est pas obtenue.
  const url = useProfilePhotoUrl(identity.profile_picture_url);

  if (url && url !== failedUrl) {
    return (
      <img
        src={url}
        alt=""
        aria-hidden="true"
        onError={() => setFailedUrl(url)}
        className={`shrink-0 rounded-full object-cover ${className}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-brand-700 font-semibold text-on-color ${className}`}
    >
      {getInitials(identity)}
    </span>
  );
}
