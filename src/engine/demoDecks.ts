import type { DeckInput, NoteInput, NoteType } from '../db/types'

type Sample = [string, string, string, NoteType?]
const examples: { id: string; name: string; description: string; samples: Sample[] }[] = [
  {
    id: 'demo-systems',
    name: 'System Design',
    description: 'Distributed systems, storage, and the trade-offs behind them.',
    samples: [
      [
        'During a network partition, what trade-off does the CAP theorem describe?',
        'A distributed system cannot guarantee both **linearizable consistency** and **availability** for every request while the partition lasts.',
        'distributed-systems',
      ],
      [
        'Why add jitter to exponential backoff?',
        'Randomizing each retry delay spreads requests over time and prevents synchronized retries from overwhelming a recovering service.',
        'reliability',
      ],
      [
        'How does consistent hashing reduce data movement?',
        'Adding a node changes ownership of a small portion of the hash ring. Keys outside that range keep their existing owner.',
        'partitioning',
      ],
      [
        'What makes a request idempotent?',
        'Repeating it has the same intended effect on the server as performing it once.',
        'api-design',
      ],
      [
        'When is a Bloom filter useful?',
        'Use it to rule out absent keys cheaply. A positive result still requires a lookup because false positives are possible.',
        'data-structures',
      ],
      [
        'In a write-ahead log, changes are persisted {{c1::before::when?}} the corresponding data pages.',
        'The log allows committed changes to be replayed after a crash.',
        'storage',
        'cloze',
      ],
      [
        'Why can a slow consumer cause trouble in a message queue?',
        'If arrivals exceed its processing rate, the backlog grows and message latency increases. Backpressure helps keep incoming work bounded.',
        'queues',
      ],
      [
        'What does the 99th percentile of request latency measure?',
        'The duration below which approximately 99% of observed requests finish.',
        'performance',
      ],
    ],
  },
  {
    id: 'demo-typescript',
    name: 'TypeScript & React Internals',
    description: 'Reason about types, closures, and the React render cycle.',
    samples: [
      [
        'What type does TypeScript infer for `value` inside this branch?\n\n```ts\nfunction show(value: string | number) {\n  if (typeof value === "string") {\n    return value.toUpperCase()\n  }\n}\n```',
        'The `typeof` guard narrows `value` to **string** within the branch.',
        'typescript',
      ],
      [
        'What does a stable React list key identify?',
        'A particular child among its siblings across renders, so React can preserve the correct component state.',
        'react',
      ],
      [
        'What does `never` represent in TypeScript?',
        'A type with no possible values. It can be used to check that a discriminated union has been handled exhaustively.',
        'typescript',
      ],
      [
        'Why use a functional updater to increment a React counter twice?',
        '```tsx\nsetCount(c => c + 1)\nsetCount(c => c + 1)\n```\nEach updater receives the pending result of the previous update.',
        'react',
      ],
      [
        'What is the purpose of `useRef`?',
        'Keep a mutable value across renders. Updating `current` does not itself schedule a render.',
        'react',
      ],
      [
        'The TypeScript operator {{c1::keyof}} produces a union of the keys of a type.',
        '',
        'typescript',
        'cloze',
      ],
    ],
  },
  {
    id: 'demo-math',
    name: 'Math & Cloze Showcase',
    description: 'Recall identities and relationships through equations and cloze deletions.',
    samples: [
      [
        'What is the derivative of $x^n$ with respect to $x$ for a positive integer $n$?',
        '$$\\frac{d}{dx} x^n = n x^{n-1}$$',
        'calculus',
      ],
      [
        'In Bayes’ rule, the posterior is proportional to the {{c1::likelihood}} multiplied by the {{c2::prior}}.',
        '$$P(A \\mid B) = \\frac{P(B \\mid A) P(A)}{P(B)}$$',
        'probability',
        'cloze',
      ],
      [
        'What is the expected value of a fair six-sided die?',
        '$$E[X] = \\frac{1+2+3+4+5+6}{6} = 3.5$$',
        'probability',
      ],
      [
        'What does a zero dot product tell you about two nonzero real vectors?',
        'The vectors are orthogonal to each other.',
        'linear-algebra',
      ],
      [
        'In a right triangle, the square of the {{c1::hypotenuse}} equals the sum of the squares of the other two sides.',
        '$$a^2 + b^2 = c^2$$',
        'geometry',
        'cloze',
      ],
    ],
  },
]

export const demoDecks: DeckInput[] = examples.map(({ id, name, description }) => ({ id, name, description }))
export const demoNotes: NoteInput[] = examples.flatMap((deck) =>
  deck.samples.map(([front_md, back_md, tag, type], index) => ({
    id: deck.id + '-note-' + (index + 1),
    deck_id: deck.id,
    front_md,
    back_md,
    note_type: type ?? 'basic',
    tags: [tag],
  })),
)
