export interface Artwork {
  id: string;
  title: string;
  artist: string;
  image: string;
  alt: string;
}

export interface Artist {
  id: string;
  name: string;
  subtitle: string;
  avatar: string;
  artworkImage: string;
  likes?: string;
  artworksCount?: number;
}

export interface StatItem {
  label: string;
  value: string;
}

export interface NavItem {
  label: string;
  href: string;
}
