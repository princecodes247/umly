import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BookOpen, X } from 'lucide-react'
import type { DiagramType } from '../../lib/diagramStorage'

type GuideTab = 'use_case' | 'class' | 'er' | 'dfd'

interface UmlCheatsheetModalProps {
  isOpen: boolean
  onClose: () => void
  defaultDiagramType?: DiagramType
}

const TABS: { id: GuideTab; label: string; spec: string }[] = [
  { id: 'use_case', label: 'Use Case', spec: 'OMG UML 2.5 · Use Case' },
  { id: 'class', label: 'Class', spec: 'OMG UML 2.5 · Class' },
  { id: 'er', label: 'ER', spec: "Information Engineering · Crow's Foot" },
  { id: 'dfd', label: 'Data Flow', spec: 'Gane & Sarson · Data Flow' },
]

function normalizeTab(type?: DiagramType): GuideTab {
  if (type === 'class' || type === 'er' || type === 'dfd' || type === 'use_case') {
    return type
  }
  return 'use_case'
}

interface ElementItem {
  name: string
  description: string
  visual: React.ReactNode
}

interface RelationshipItem {
  name: string
  tag?: { label: string; tone: 'blue' | 'amber' | 'green' | 'purple' | 'neutral' }
  description: string
  visual: React.ReactNode
}

interface GuideContent {
  elementsTitle: string
  elements: ElementItem[]
  relationshipsTitle: string
  relationships: RelationshipItem[]
  rules: React.ReactNode[]
}

const TAG_TONE_CLASS: Record<
  NonNullable<RelationshipItem['tag']>['tone'],
  string
> = {
  blue: 'bg-[var(--notion-blue-bg)] text-[var(--notion-blue-text)]',
  amber: 'bg-[var(--notion-yellow-bg)] text-[var(--notion-yellow-text)]',
  green: 'bg-[var(--notion-green-bg)] text-[var(--notion-green-text)]',
  purple: 'bg-[var(--notion-purple-bg)] text-[var(--notion-purple-text)]',
  neutral: 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)]',
}

/* -------------------------------------------------------------------------- */
/*  Crisp SVG Notation Specimens                                              */
/* -------------------------------------------------------------------------- */

const UseCaseActorSvg = () => (
  <svg viewBox="0 0 80 48" className="w-20 h-12" fill="none" aria-hidden="true">
    <circle cx="40" cy="11" r="5" stroke="var(--text-primary)" strokeWidth="1.6" />
    <path
      d="M40 16V30M29 21.5H51M40 30L32 41M40 30L48 41"
      stroke="var(--text-primary)"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const UseCaseOvalSvg = () => (
  <svg viewBox="0 0 120 48" className="w-28 h-12" fill="none" aria-hidden="true">
    <rect
      x="10"
      y="9"
      width="100"
      height="30"
      rx="15"
      fill="var(--bg-primary)"
      stroke="var(--text-primary)"
      strokeWidth="1.5"
    />
    <text
      x="60"
      y="27"
      textAnchor="middle"
      fill="var(--text-primary)"
      fontSize="10"
      fontWeight="500"
      fontFamily="var(--font-sans)"
    >
      Deposit Check
    </text>
  </svg>
)

const UseCaseBoundarySvg = () => (
  <svg viewBox="0 0 120 48" className="w-28 h-12" fill="none" aria-hidden="true">
    <rect
      x="14"
      y="5"
      width="92"
      height="38"
      rx="5"
      fill="var(--bg-primary)"
      stroke="var(--border-strong)"
      strokeWidth="1.4"
      strokeDasharray="3.5 2.5"
    />
    <text
      x="60"
      y="16"
      textAnchor="middle"
      fill="var(--text-tertiary)"
      fontSize="8.5"
      fontWeight="600"
      fontFamily="var(--font-mono)"
    >
      Banking App
    </text>
    <rect
      x="34"
      y="22"
      width="52"
      height="14"
      rx="7"
      stroke="var(--text-secondary)"
      strokeWidth="1.2"
      fill="var(--bg-secondary)"
    />
  </svg>
)

const ConnectorSvg: React.FC<{
  leftLabel: string
  rightLabel: string
  stereotype?: string
  dashed?: boolean
  marker: 'none' | 'open-arrow' | 'hollow-triangle' | 'hollow-diamond' | 'filled-diamond' | 'filled-arrow'
  color?: string
}> = ({
  leftLabel,
  rightLabel,
  stereotype,
  dashed = false,
  marker,
  color = 'var(--text-primary)',
}) => {
  const lineStart = 42
  const lineEnd = marker === 'hollow-triangle' ? 124 : marker === 'open-arrow' || marker === 'filled-arrow' ? 132 : 134
  const startOffset = marker === 'hollow-diamond' || marker === 'filled-diamond' ? 56 : lineStart

  return (
    <svg viewBox="0 0 176 34" className="w-44 h-8 shrink-0" fill="none" aria-hidden="true">
      {/* Left endpoint */}
      <rect
        x="1"
        y="8"
        width="38"
        height="18"
        rx="4"
        fill="var(--bg-primary)"
        stroke="var(--border-default)"
        strokeWidth="1"
      />
      <text
        x="20"
        y="20"
        textAnchor="middle"
        fill="var(--text-secondary)"
        fontSize="8.5"
        fontWeight="500"
        fontFamily="var(--font-mono)"
      >
        {leftLabel}
      </text>

      {/* Right endpoint */}
      <rect
        x="137"
        y="8"
        width="38"
        height="18"
        rx="4"
        fill="var(--bg-primary)"
        stroke="var(--border-default)"
        strokeWidth="1"
      />
      <text
        x="156"
        y="20"
        textAnchor="middle"
        fill="var(--text-secondary)"
        fontSize="8.5"
        fontWeight="500"
        fontFamily="var(--font-mono)"
      >
        {rightLabel}
      </text>

      {/* Connector line */}
      <line
        x1={startOffset}
        y1="17"
        x2={lineEnd}
        y2="17"
        stroke={color}
        strokeWidth="1.5"
        strokeDasharray={dashed ? '4 3' : undefined}
      />

      {/* Stereotype label */}
      {stereotype && (
        <text
          x="88"
          y="10.5"
          textAnchor="middle"
          fill={color}
          fontSize="8.5"
          fontWeight="600"
          fontFamily="var(--font-mono)"
        >
          {stereotype}
        </text>
      )}

      {/* Markers */}
      {marker === 'open-arrow' && (
        <path
          d="M126 12.5L133.5 17L126 21.5"
          stroke={color}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {marker === 'filled-arrow' && (
        <path
          d="M126 12.5L134 17L126 21.5Z"
          fill={color}
          stroke={color}
          strokeWidth="1"
          strokeLinejoin="round"
        />
      )}
      {marker === 'hollow-triangle' && (
        <path
          d="M124 11.5L134 17L124 22.5Z"
          fill="var(--bg-primary)"
          stroke={color}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
      {marker === 'hollow-diamond' && (
        <path
          d="M41 17L48.5 12L56 17L48.5 22Z"
          fill="var(--bg-primary)"
          stroke={color}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
      {marker === 'filled-diamond' && (
        <path
          d="M41 17L48.5 12L56 17L48.5 22Z"
          fill={color}
          stroke={color}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
    </svg>
  )
}

const ClassBoxSvg: React.FC<{ stereotype?: string; title: string; italic?: boolean }> = ({
  stereotype,
  title,
  italic = false,
}) => (
  <svg viewBox="0 0 120 52" className="w-28 h-12" fill="none" aria-hidden="true">
    <rect
      x="12"
      y="4"
      width="96"
      height="44"
      rx="4"
      fill="var(--bg-primary)"
      stroke="var(--text-primary)"
      strokeWidth="1.4"
    />
    <line x1="12" y1="21" x2="108" y2="21" stroke="var(--border-default)" strokeWidth="1" />
    <line x1="12" y1="35" x2="108" y2="35" stroke="var(--border-default)" strokeWidth="1" />
    {stereotype ? (
      <>
        <text
          x="60"
          y="11"
          textAnchor="middle"
          fill="var(--text-tertiary)"
          fontSize="6.8"
          fontFamily="var(--font-mono)"
        >
          {stereotype}
        </text>
        <text
          x="60"
          y="18.5"
          textAnchor="middle"
          fill="var(--text-primary)"
          fontSize="8.5"
          fontWeight="600"
          fontFamily="var(--font-sans)"
        >
          {title}
        </text>
      </>
    ) : (
      <text
        x="60"
        y="15.5"
        textAnchor="middle"
        fill="var(--text-primary)"
        fontSize="9"
        fontWeight="600"
        fontStyle={italic ? 'italic' : 'normal'}
        fontFamily="var(--font-sans)"
      >
        {title}
      </text>
    )}
    <text x="18" y="30.5" fill="var(--text-secondary)" fontSize="7.5" fontFamily="var(--font-mono)">
      - id: string
    </text>
    <text x="18" y="43.5" fill="var(--text-secondary)" fontSize="7.5" fontFamily="var(--font-mono)">
      + save(): void
    </text>
  </svg>
)

const ErEntitySvg = () => (
  <svg viewBox="0 0 128 52" className="w-32 h-12" fill="none" aria-hidden="true">
    <rect
      x="10"
      y="4"
      width="108"
      height="44"
      rx="4"
      fill="var(--bg-primary)"
      stroke="var(--text-primary)"
      strokeWidth="1.4"
    />
    <rect x="10.7" y="4.7" width="106.6" height="14.5" rx="3" fill="var(--bg-secondary)" />
    <line x1="10" y1="19.5" x2="118" y2="19.5" stroke="var(--border-default)" strokeWidth="1" />
    <text
      x="64"
      y="14.5"
      textAnchor="middle"
      fill="var(--text-primary)"
      fontSize="8.5"
      fontWeight="600"
      fontFamily="var(--font-sans)"
    >
      ORDER
    </text>
    <text x="16" y="31" fill="var(--notion-yellow-text)" fontSize="7.5" fontWeight="700" fontFamily="var(--font-mono)">
      PK
    </text>
    <text x="32" y="31" fill="var(--text-primary)" fontSize="7.5" fontFamily="var(--font-mono)">
      order_id
    </text>
    <text x="16" y="42.5" fill="var(--notion-blue-text)" fontSize="7.5" fontWeight="700" fontFamily="var(--font-mono)">
      FK
    </text>
    <text x="32" y="42.5" fill="var(--text-secondary)" fontSize="7.5" fontFamily="var(--font-mono)">
      user_id
    </text>
  </svg>
)

const ErJoinEntitySvg = () => (
  <svg viewBox="0 0 128 52" className="w-32 h-12" fill="none" aria-hidden="true">
    <rect
      x="10"
      y="4"
      width="108"
      height="44"
      rx="4"
      fill="var(--bg-primary)"
      stroke="var(--notion-green-text)"
      strokeWidth="1.4"
    />
    <line x1="10" y1="19.5" x2="118" y2="19.5" stroke="var(--border-default)" strokeWidth="1" />
    <text
      x="64"
      y="14.5"
      textAnchor="middle"
      fill="var(--text-primary)"
      fontSize="8"
      fontWeight="600"
      fontFamily="var(--font-sans)"
    >
      ENROLLMENT
    </text>
    <text x="16" y="31" fill="var(--notion-blue-text)" fontSize="7.2" fontWeight="700" fontFamily="var(--font-mono)">
      PK,FK
    </text>
    <text x="45" y="31" fill="var(--text-secondary)" fontSize="7.5" fontFamily="var(--font-mono)">
      student_id
    </text>
    <text x="16" y="42.5" fill="var(--notion-blue-text)" fontSize="7.2" fontWeight="700" fontFamily="var(--font-mono)">
      PK,FK
    </text>
    <text x="45" y="42.5" fill="var(--text-secondary)" fontSize="7.5" fontFamily="var(--font-mono)">
      course_id
    </text>
  </svg>
)

const ErCardinalitySvg: React.FC<{
  kind: 'one_only' | 'zero_or_one' | 'one_or_many' | 'zero_or_many'
}> = ({ kind }) => {
  const color = 'var(--text-primary)'
  return (
    <svg viewBox="0 0 176 34" className="w-44 h-8 shrink-0" fill="none" aria-hidden="true">
      <rect
        x="4"
        y="7"
        width="26"
        height="20"
        rx="3.5"
        fill="var(--bg-primary)"
        stroke="var(--border-default)"
        strokeWidth="1"
      />
      <text
        x="17"
        y="20"
        textAnchor="middle"
        fill="var(--text-tertiary)"
        fontSize="8"
        fontFamily="var(--font-mono)"
      >
        A
      </text>
      <line x1="30" y1="17" x2="146" y2="17" stroke={color} strokeWidth="1.5" />
      <rect
        x="146"
        y="7"
        width="26"
        height="20"
        rx="3.5"
        fill="var(--bg-primary)"
        stroke="var(--border-default)"
        strokeWidth="1"
      />
      <text
        x="159"
        y="20"
        textAnchor="middle"
        fill="var(--text-tertiary)"
        fontSize="8"
        fontFamily="var(--font-mono)"
      >
        B
      </text>

      {kind === 'one_only' && (
        <>
          <line x1="130" y1="10" x2="130" y2="24" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="137" y1="10" x2="137" y2="24" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {kind === 'zero_or_one' && (
        <>
          <circle cx="126" cy="17" r="4" fill="var(--bg-primary)" stroke={color} strokeWidth="1.6" />
          <line x1="137" y1="10" x2="137" y2="24" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {kind === 'one_or_many' && (
        <>
          <line x1="128" y1="10" x2="128" y2="24" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M133 17L145 10M133 17L145 24" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {kind === 'zero_or_many' && (
        <>
          <circle cx="124" cy="17" r="4" fill="var(--bg-primary)" stroke={color} strokeWidth="1.6" />
          <path d="M133 17L145 10M133 17L145 24" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

const DfdEntitySvg = () => (
  <svg viewBox="0 0 120 48" className="w-28 h-12" fill="none" aria-hidden="true">
    <rect
      x="14"
      y="9"
      width="92"
      height="30"
      rx="2"
      fill="var(--bg-primary)"
      stroke="var(--text-primary)"
      strokeWidth="1.5"
    />
    <text
      x="60"
      y="27"
      textAnchor="middle"
      fill="var(--text-primary)"
      fontSize="9.5"
      fontWeight="500"
      fontFamily="var(--font-sans)"
    >
      Customer
    </text>
  </svg>
)

const DfdProcessSvg = () => (
  <svg viewBox="0 0 120 48" className="w-28 h-12" fill="none" aria-hidden="true">
    <rect
      x="14"
      y="5"
      width="92"
      height="38"
      rx="9"
      fill="var(--bg-primary)"
      stroke="var(--text-primary)"
      strokeWidth="1.5"
    />
    <line x1="14" y1="18" x2="106" y2="18" stroke="var(--border-default)" strokeWidth="1" />
    <text
      x="60"
      y="14"
      textAnchor="middle"
      fill="var(--text-tertiary)"
      fontSize="8"
      fontWeight="600"
      fontFamily="var(--font-mono)"
    >
      1.0
    </text>
    <text
      x="60"
      y="33"
      textAnchor="middle"
      fill="var(--text-primary)"
      fontSize="9"
      fontWeight="500"
      fontFamily="var(--font-sans)"
    >
      Validate Order
    </text>
  </svg>
)

const DfdStoreSvg = () => (
  <svg viewBox="0 0 120 48" className="w-28 h-12" fill="none" aria-hidden="true">
    <path
      d="M106 11H16V37H106"
      fill="var(--bg-primary)"
      stroke="var(--text-primary)"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <line x1="36" y1="11" x2="36" y2="37" stroke="var(--text-primary)" strokeWidth="1.4" />
    <text
      x="26"
      y="27"
      textAnchor="middle"
      fill="var(--text-tertiary)"
      fontSize="8.5"
      fontWeight="600"
      fontFamily="var(--font-mono)"
    >
      D1
    </text>
    <text
      x="70"
      y="27"
      textAnchor="middle"
      fill="var(--text-primary)"
      fontSize="9.5"
      fontWeight="500"
      fontFamily="var(--font-sans)"
    >
      Orders
    </text>
  </svg>
)

/* -------------------------------------------------------------------------- */
/*  Guide Content by Diagram Type                                             */
/* -------------------------------------------------------------------------- */

const GUIDE_CONTENT: Record<GuideTab, GuideContent> = {
  use_case: {
    elementsTitle: 'Elements',
    elements: [
      {
        name: 'Actor',
        description: 'External person, role, or API placed outside the system boundary.',
        visual: <UseCaseActorSvg />,
      },
      {
        name: 'Use Case',
        description: 'Observable user goal written as an action verb + noun.',
        visual: <UseCaseOvalSvg />,
      },
      {
        name: 'System Boundary',
        description: 'Encloses all in-scope use cases; actors always stay outside.',
        visual: <UseCaseBoundarySvg />,
      },
    ],
    relationshipsTitle: 'Relationships',
    relationships: [
      {
        name: 'Association',
        description: 'Solid line connecting an actor to a use case it participates in.',
        visual: <ConnectorSvg leftLabel="Actor" rightLabel="UC" marker="none" />,
      },
      {
        name: '«include»',
        tag: { label: 'Mandatory', tone: 'blue' },
        description: 'Base use case always executes the included sub-flow to succeed.',
        visual: (
          <ConnectorSvg
            leftLabel="Base"
            rightLabel="Sub"
            stereotype="«include»"
            dashed
            marker="open-arrow"
            color="var(--notion-blue-text)"
          />
        ),
      },
      {
        name: '«extend»',
        tag: { label: 'Optional', tone: 'amber' },
        description: 'Conditional branch — arrow points back toward the base use case.',
        visual: (
          <ConnectorSvg
            leftLabel="Opt"
            rightLabel="Base"
            stereotype="«extend»"
            dashed
            marker="open-arrow"
            color="var(--notion-yellow-text)"
          />
        ),
      },
      {
        name: 'Generalization',
        tag: { label: 'Inherits', tone: 'green' },
        description: 'Child inherits behavior from parent (Actor → Actor or UC → UC).',
        visual: (
          <ConnectorSvg
            leftLabel="Child"
            rightLabel="Parent"
            marker="hollow-triangle"
            color="var(--notion-green-text)"
          />
        ),
      },
    ],
    rules: [
      <>
        Connect an <strong>Actor</strong> to a Use Case with a solid <strong>Association</strong> only — never <code>«include»</code> or <code>«extend»</code>.
      </>,
      <>
        Connect two <strong>Actors</strong> only for generalization (e.g. Surgeon ──▷ Doctor).
      </>,
      <>
        Check arrow direction: <code>«include»</code> points to the required sub-flow; <code>«extend»</code> points <strong>back</strong> to the base.
      </>,
    ],
  },

  class: {
    elementsTitle: 'Elements',
    elements: [
      {
        name: 'Class',
        description: 'Name, attributes, and methods. Prefix members with + public, - private, # protected.',
        visual: <ClassBoxSvg title="Account" />,
      },
      {
        name: 'Interface',
        description: 'Contract defining operations that concrete classes realize.',
        visual: <ClassBoxSvg stereotype="«interface»" title="Payable" />,
      },
      {
        name: 'Abstract Class',
        description: 'Italicized header; cannot be instantiated directly without a subclass.',
        visual: <ClassBoxSvg title="Shape" italic />,
      },
    ],
    relationshipsTitle: 'Relationships',
    relationships: [
      {
        name: 'Generalization',
        tag: { label: 'is-a', tone: 'green' },
        description: 'Solid line with hollow triangle pointing from subclass to superclass.',
        visual: (
          <ConnectorSvg
            leftLabel="Sub"
            rightLabel="Super"
            marker="hollow-triangle"
            color="var(--notion-green-text)"
          />
        ),
      },
      {
        name: 'Realization',
        tag: { label: 'Implements', tone: 'purple' },
        description: 'Dashed line with hollow triangle pointing to the implemented interface.',
        visual: (
          <ConnectorSvg
            leftLabel="Class"
            rightLabel="Iface"
            dashed
            marker="hollow-triangle"
            color="var(--notion-purple-text)"
          />
        ),
      },
      {
        name: 'Aggregation',
        tag: { label: 'Shared', tone: 'blue' },
        description: 'Hollow diamond on the whole; parts can exist independently.',
        visual: (
          <ConnectorSvg
            leftLabel="Whole"
            rightLabel="Part"
            marker="hollow-diamond"
            color="var(--notion-blue-text)"
          />
        ),
      },
      {
        name: 'Composition',
        tag: { label: 'Owned', tone: 'amber' },
        description: 'Filled diamond on the whole; parts are destroyed with the whole.',
        visual: (
          <ConnectorSvg
            leftLabel="Whole"
            rightLabel="Part"
            marker="filled-diamond"
            color="var(--notion-yellow-text)"
          />
        ),
      },
      {
        name: 'Dependency',
        tag: { label: 'Uses', tone: 'neutral' },
        description: 'Dashed open arrow for a temporary usage or parameter reference.',
        visual: (
          <ConnectorSvg
            leftLabel="Client"
            rightLabel="Target"
            dashed
            marker="open-arrow"
          />
        ),
      },
    ],
    rules: [
      <>
        Place the <strong>diamond</strong> on the <strong>whole</strong> (container) end, never on the part.
      </>,
      <>
        Use <strong>Composition</strong> (filled) only when the child cannot outlive its parent; otherwise use <strong>Aggregation</strong> (hollow).
      </>,
      <>
        Use <strong>Realization</strong> (dashed ▷) for interfaces and <strong>Generalization</strong> (solid ▷) for class inheritance.
      </>,
    ],
  },

  er: {
    elementsTitle: 'Elements',
    elements: [
      {
        name: 'Entity',
        description: 'Table with a unique Primary Key (PK), typed columns, and Foreign Keys (FK).',
        visual: <ErEntitySvg />,
      },
      {
        name: 'Associative / Join Entity',
        description: 'Resolves a many-to-many relationship using a composite PK of both FKs.',
        visual: <ErJoinEntitySvg />,
      },
    ],
    relationshipsTitle: "Crow's Foot Cardinality",
    relationships: [
      {
        name: 'One and only one',
        tag: { label: '1..1', tone: 'blue' },
        description: 'Mandatory single record — double vertical bar.',
        visual: <ErCardinalitySvg kind="one_only" />,
      },
      {
        name: 'Zero or one',
        tag: { label: '0..1', tone: 'neutral' },
        description: 'Optional single record — circle + vertical bar.',
        visual: <ErCardinalitySvg kind="zero_or_one" />,
      },
      {
        name: 'One or many',
        tag: { label: '1..*', tone: 'green' },
        description: 'Mandatory multiple records — vertical bar + crow’s foot.',
        visual: <ErCardinalitySvg kind="one_or_many" />,
      },
      {
        name: 'Zero or many',
        tag: { label: '0..*', tone: 'amber' },
        description: 'Optional multiple records — circle + crow’s foot.',
        visual: <ErCardinalitySvg kind="zero_or_many" />,
      },
    ],
    rules: [
      <>
        The <strong>Foreign Key (FK)</strong> always lives on the <strong>many</strong> side of a one-to-many relationship.
      </>,
      <>
        Resolve <strong>many-to-many</strong> relationships with an associative join table (e.g. <code>ENROLLMENT</code>).
      </>,
      <>
        Every entity should declare at least one <strong>Primary Key (PK)</strong> to uniquely identify each row.
      </>,
    ],
  },

  dfd: {
    elementsTitle: 'Elements',
    elements: [
      {
        name: 'External Entity',
        description: 'Person, role, or outside system that sends or receives data.',
        visual: <DfdEntitySvg />,
      },
      {
        name: 'Process',
        description: 'Numbered verb phrase (e.g. 1.0 Validate Order) that transforms data.',
        visual: <DfdProcessSvg />,
      },
      {
        name: 'Data Store',
        description: 'Repository of data at rest, labeled with an ID (e.g. D1 Orders).',
        visual: <DfdStoreSvg />,
      },
    ],
    relationshipsTitle: 'Connectors',
    relationships: [
      {
        name: 'Data Flow',
        tag: { label: 'Noun phrase', tone: 'blue' },
        description: 'Labeled directed arrow showing data moving into or out of a process.',
        visual: (
          <ConnectorSvg
            leftLabel="Entity"
            rightLabel="1.0"
            stereotype="Order Info"
            marker="filled-arrow"
            color="var(--notion-blue-text)"
          />
        ),
      },
    ],
    rules: [
      <>
        Every flow must touch at least one <strong>Process</strong> — never connect Entity↔Entity, Store↔Store, or Entity↔Store directly.
      </>,
      <>
        Avoid <strong>black holes</strong> (inputs with no output) and <strong>miracles</strong> (outputs with no input).
      </>,
      <>
        Label flows with <strong>data nouns</strong> (e.g. <em>Payment Receipt</em>), not action verbs.
      </>,
    ],
  },
}

export const UmlCheatsheetModal: React.FC<UmlCheatsheetModalProps> = ({
  isOpen,
  onClose,
  defaultDiagramType,
}) => {
  const [activeTab, setActiveTab] = useState<GuideTab>(() =>
    normalizeTab(defaultDiagramType)
  )

  useEffect(() => {
    if (isOpen) {
      setActiveTab(normalizeTab(defaultDiagramType))
    }
  }, [isOpen, defaultDiagramType])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  const currentTabMeta = TABS.find((t) => t.id === activeTab) ?? TABS[0]
  const content = GUIDE_CONTENT[activeTab]

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/50 backdrop-blur-[2px] select-none"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Notation Guide"
            className="relative w-full max-w-[680px] bg-[var(--bg-primary)] rounded-2xl border border-[var(--border-default)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="px-5 pt-4 pb-3.5 border-b border-[var(--border-subtle)] flex flex-col gap-3 shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)] leading-snug">
                      Notation Guide
                    </h2>
                    <p className="text-[11px] text-[var(--text-tertiary)] font-mono truncate">
                      {currentTabMeta.spec}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close notation guide"
                  className="p-1.5 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)] transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Segmented Diagram Type Tabs */}
              <div
                role="tablist"
                aria-label="Diagram notation type"
                className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] self-start"
              >
                {TABS.map((tab) => {
                  const isActive = tab.id === activeTab
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3 py-1 rounded-[6px] text-xs font-medium transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                      }`}
                    >
                      {tab.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Body */}
            <div className="px-5 py-4 overflow-y-auto space-y-5 flex-1">
              {/* Section 1: Elements */}
              <section className="space-y-2.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                  {content.elementsTitle}
                </h3>
                <div
                  className={`grid grid-cols-1 gap-2.5 ${
                    content.elements.length === 2
                      ? 'sm:grid-cols-2'
                      : 'sm:grid-cols-3'
                  }`}
                >
                  {content.elements.map((el) => (
                    <div
                      key={el.name}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/45 overflow-hidden flex flex-col"
                    >
                      <div className="h-[68px] flex items-center justify-center bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] px-3">
                        {el.visual}
                      </div>
                      <div className="p-3 space-y-1">
                        <div className="text-xs font-semibold text-[var(--text-primary)]">
                          {el.name}
                        </div>
                        <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                          {el.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Section 2: Relationships / Connectors */}
              <section className="space-y-2.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                  {content.relationshipsTitle}
                </h3>
                <div className="rounded-xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden bg-[var(--bg-primary)]">
                  {content.relationships.map((rel) => (
                    <div
                      key={rel.name}
                      className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4"
                    >
                      <div className="flex items-center justify-center rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] px-2 py-1 shrink-0 sm:w-[192px]">
                        {rel.visual}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {rel.name}
                          </span>
                          {rel.tag && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium leading-none ${TAG_TONE_CLASS[rel.tag.tone]}`}
                            >
                              {rel.tag.label}
                            </span>
                          )}
                        </div>
                        <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                          {rel.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Section 3: Key Rules */}
              <section className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                  Key Rules
                </h3>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/55 px-3.5 py-3">
                  <ol className="space-y-2">
                    {content.rules.map((rule, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-[11.5px] text-[var(--text-secondary)] leading-relaxed"
                      >
                        <span className="w-4 h-4 rounded-full bg-[var(--bg-primary)] border border-[var(--border-default)] text-[10px] font-mono font-semibold text-[var(--text-tertiary)] flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <span className="[&_strong]:font-semibold [&_strong]:text-[var(--text-primary)]">
                          {rule}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 flex items-center justify-between gap-3 shrink-0">
              <span className="text-[11px] text-[var(--text-tertiary)] hidden sm:inline-flex items-center gap-1.5">
                Press
                <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-primary)] border border-[var(--border-subtle)] font-mono text-[10px] text-[var(--text-secondary)]">
                  Esc
                </kbd>
                to close
              </span>
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto inline-flex items-center justify-center rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--hover-bg)] text-[var(--text-primary)] border border-[var(--border-default)] font-medium text-xs px-4 py-1.5 transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
