import { useEffect } from 'react';
import { useOwner } from '../owner.ts';

/** Where Spacefast's sign-in sends the owner back to. Visitors who get here see why there's nothing for them. */
export function OwnerPage({ navigate }: { navigate(path: string): void }) {
  const owner = useOwner();
  useEffect(() => { if (owner) navigate('/concerts'); }, [owner, navigate]);
  return (
    <div className="empty">
      <h1 className="empty-title">{owner === null ? 'Checking…' : owner ? 'Signed in.' : 'This page is for the owner of this feed.'}</h1>
    </div>
  );
}
