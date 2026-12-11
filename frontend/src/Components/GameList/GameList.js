import React from 'react';

import { games, moreDemos } from '../../data/projects';

// Short list of side-project games: one line each, plus a link to more
// demos on GitHub.
export default function GameList() {
  return (
    <div className='game-list'>
      <ul>
        {games.map((g) => (
          <li key={g.slug}>
            <div>
              <h3>{g.name}</h3>
              <p>{g.summary}</p>
            </div>
            <div className='game-links'>
              {g.links.map((link) => (
                <a key={link.url} href={link.url} className='text-link'>{link.label}</a>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <a href={moreDemos.url} className='btn btn--ghost'>{moreDemos.label}</a>
    </div>
  );
}
