'use client';

import { useWindowManager } from '../WindowManager';
import AuraWindow from './AuraWindow';
import DuetWindow from './DuetWindow';
import AMZToolsWindow from './AMZToolsWindow';
import PrimalHuntWindow from './PrimalHuntWindow';
import PrimalHunt3DWindow from './PrimalHunt3DWindow';
import StudForgeWindow from './StudForgeWindow';
import HoleHaulWindow from './HoleHaulWindow';
import ShardfallWindow from './ShardfallWindow';
import StarwingWindow from './StarwingWindow';
import TinyTurboWindow from './TinyTurboWindow';

import FranklinWindow from './FranklinWindow';

import SuperKickSquadWindow from './SuperKickSquadWindow';


interface Project {
  id: string;
  name: string;
  icon: React.ReactNode;
  windowContent: React.ReactNode;
  windowSize: { width: number; height: number };
}

const projects: Project[] = [
  {
    id: 'super-kick-squad',
    name: 'Super Kick Squad',
    icon: <img src="/super-kick-squad/icon.svg" alt="" className="w-10 h-10" />,
    windowContent: <SuperKickSquadWindow />,
    windowSize: { width: 920, height: 760 },
  },
  {
    id: 'tiny-turbo',
    name: 'Tiny Turbo Club',
    icon: <img src="/tiny-turbo/icon.svg" alt="" className="w-10 h-10" />,
    windowContent: <TinyTurboWindow />,
    windowSize: { width: 1100, height: 740 },
  },
  {
    id: 'aura',
    name: 'Aura Platform',
    icon: (
      <img src="/images/aura-logo.png" alt="Aura" className="w-10 h-10 object-contain" />
    ),
    windowContent: <AuraWindow />,
    windowSize: { width: 600, height: 520 },
  },
  {
    id: 'amz-tools',
    name: 'AMZ Tools',
    icon: (
      <svg viewBox="0 0 48 48" className="w-10 h-10">
        <rect x="4" y="4" width="40" height="40" rx="4" fill="#FFB81C" />
        <path d="M12 28c8 4 16 4 24 0" stroke="#232F3E" strokeWidth="3" fill="none" />
        <path d="M34 28l2 4-4-2" fill="#232F3E" />
        <rect x="16" y="14" width="16" height="12" rx="2" fill="#232F3E" />
      </svg>
    ),
    windowContent: <AMZToolsWindow />,
    windowSize: { width: 600, height: 520 },
  },
  {
    id: 'duet',
    name: 'Duet',
    icon: (
      <img src="/images/duet-logo.png" alt="Duet" className="w-10 h-10 object-contain" />
    ),
    windowContent: <DuetWindow />,
    windowSize: { width: 600, height: 520 },
  },
  {
    id: 'primal-hunt',
    name: 'Primal Hunt',
    icon: (
      <svg viewBox="0 0 48 48" className="w-10 h-10">
        <rect x="4" y="4" width="40" height="40" rx="4" fill="#1a1a2e" />
        <circle cx="24" cy="20" r="10" fill="#4a0" opacity="0.6" />
        <text x="24" y="24" textAnchor="middle" fontSize="14">🎯</text>
        <text x="16" y="40" fontSize="10">👹</text>
        <text x="28" y="40" fontSize="10">🏃</text>
      </svg>
    ),
    windowContent: <PrimalHuntWindow />,
    windowSize: { width: 800, height: 600 },
  },
  {
    id: 'primal-hunt-3d',
    name: 'Primal Hunt 3D',
    icon: (
      <svg viewBox="0 0 48 48" className="w-10 h-10">
        <rect x="4" y="4" width="40" height="40" rx="8" fill="#14211f" />
        <path d="M11 13 C12 21 15 24 19 25 L29 25 C33 24 36 21 37 13 C33 17 30 18 28 18 L20 18 C18 18 15 17 11 13 Z" fill="#e8d9b4" />
        <path d="M15 22 L33 22 L30 36 L24 40 L18 36 Z" fill="#8a2f1c" />
        <path d="M18 27 L22.5 29 L18.5 30.5 Z M30 27 L25.5 29 L29.5 30.5 Z" fill="#ffb45c" />
      </svg>
    ),
    windowContent: <PrimalHunt3DWindow />,
    windowSize: { width: 1100, height: 700 },
  },
  {
    id: 'studforge',
    name: 'StudForge',
    icon: (
      <svg viewBox="0 0 48 48" className="w-10 h-10">
        <rect x="4" y="4" width="40" height="40" rx="6" fill="#C91A09" />
        <circle cx="16" cy="16" r="5" fill="#E62310" stroke="#FFF" strokeWidth="1" />
        <circle cx="32" cy="16" r="5" fill="#E62310" stroke="#FFF" strokeWidth="1" />
        <circle cx="16" cy="32" r="5" fill="#E62310" stroke="#FFF" strokeWidth="1" />
        <circle cx="32" cy="32" r="5" fill="#E62310" stroke="#FFF" strokeWidth="1" />
      </svg>
    ),
    windowContent: <StudForgeWindow />,
    windowSize: { width: 880, height: 640 },
  },
  {
    id: 'hole-haul',
    name: 'Hole Haul',
    icon: (
      <svg viewBox="0 0 48 48" className="w-10 h-10">
        <rect x="4" y="4" width="40" height="40" rx="8" fill="#7CC957" />
        <ellipse cx="24" cy="28" rx="15" ry="9" fill="#1B1530" />
        <circle cx="17" cy="15" r="4" fill="#FF5C8A" />
        <rect x="26" y="10" width="8" height="8" rx="1.5" fill="#FFCF33" />
        <circle cx="30" cy="26" r="3" fill="#6FD3FF" />
      </svg>
    ),
    windowContent: <HoleHaulWindow />,
    windowSize: { width: 420, height: 720 },
  },
  {
    id: 'shardfall',
    name: 'Shardfall',
    icon: (
      <svg viewBox="0 0 48 48" className="w-10 h-10">
        <rect x="4" y="4" width="40" height="40" rx="6" fill="#0B1220" stroke="#2F8FFF" strokeWidth="2" />
        <path d="M24 9 L31 22 L24 39 L17 22 Z" fill="#5CE1FF" />
        <path d="M24 9 L31 22 L24 26 Z" fill="#B8F3FF" />
        <path d="M11 33 L17 27 L19 35 Z" fill="#2F8FFF" />
        <path d="M37 33 L31 27 L29 35 Z" fill="#E8432E" />
      </svg>
    ),
    windowContent: <ShardfallWindow />,
    windowSize: { width: 960, height: 640 },
  },
  {
    id: 'starwing',
    name: 'Starwing 64',
    icon: (
      <svg viewBox="0 0 48 48" className="w-10 h-10">
        <rect x="4" y="4" width="40" height="40" rx="6" fill="#050814" stroke="#00ffcc" strokeWidth="2" />
        <polygon points="24,8 29,34 24,30 19,34" fill="#eef4ff" />
        <polygon points="19,22 7,35 19,31" fill="#1b4fd8" />
        <polygon points="29,22 41,35 29,31" fill="#1b4fd8" />
        <polygon points="24,14 26.5,24 21.5,24" fill="#00ffcc" />
      </svg>
    ),
    windowContent: <StarwingWindow />,
    windowSize: { width: 960, height: 640 },
  },
  {
    id: 'franklin',
    name: 'Franklin by Numbers',
    icon: (
      <svg viewBox="0 0 48 48" className="w-10 h-10">
        <rect x="4" y="4" width="40" height="40" rx="9" fill="#FBF1DF" stroke="#D9822B" strokeWidth="2" />
        <path d="M13 17 L10 28 L16 25 Z" fill="#8A5A2B" />
        <path d="M35 17 L38 28 L32 25 Z" fill="#8A5A2B" />
        <ellipse cx="24" cy="25" rx="11" ry="11.5" fill="#D9A066" />
        <ellipse cx="24" cy="30" rx="6" ry="5" fill="#F3DDBB" />
        <ellipse cx="24" cy="27.5" rx="2.6" ry="2" fill="#3A2816" />
        <circle cx="19.5" cy="22" r="1.6" fill="#3A2816" />
        <circle cx="28.5" cy="22" r="1.6" fill="#3A2816" />
        <circle cx="37" cy="11" r="5.5" fill="#2F6FE4" />
        <text x="37" y="13.6" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#FFF" fontFamily="system-ui, sans-serif">1</text>
      </svg>
    ),
    windowContent: <FranklinWindow />,
    windowSize: { width: 980, height: 700 },
  },
];

export default function ProjectsWindow() {
  const { openWindow, windows } = useWindowManager();

  const handleDoubleClick = (project: Project) => {
    const offsetIndex = windows.filter(w => w.isOpen).length;
    const availableWidth = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const availableHeight = typeof window !== 'undefined' ? window.innerHeight - 36 : 700;
    const isMobile = availableWidth < 768;

    const windowSize = isMobile
      ? { width: Math.min(availableWidth - 20, 350), height: Math.min(availableHeight - 60, 400) }
      : project.windowSize;

    let centerX = Math.max(10, (availableWidth - windowSize.width) / 2);
    let centerY = Math.max(10, (availableHeight - windowSize.height) / 2);
    const stackOffset = isMobile ? offsetIndex * 15 : offsetIndex * 30;
    centerX = Math.max(10, Math.min(centerX + stackOffset, availableWidth - windowSize.width - 10));
    centerY = Math.max(10, Math.min(centerY + stackOffset, availableHeight - windowSize.height - 10));

    openWindow({
      id: project.id,
      title: project.name,
      isMinimized: false,
      // The games and StudForge need the whole screen on a phone.

      isMaximized: isMobile && ['studforge', 'primal-hunt', 'primal-hunt-3d', 'shardfall', 'starwing', 'tiny-turbo', 'franklin', 'super-kick-squad'].includes(project.id),



      position: { x: centerX, y: centerY },
      size: windowSize,
      content: project.windowContent,
      icon: project.icon,
    });
  };

  return (
    <div className="h-full flex flex-col bg-[var(--window-bg)]">
      {/* Content */}
      <div className="flex-1 overflow-auto">
        <div className="p-4 flex flex-wrap gap-6 content-start">
          {projects.map((project) => (
            <div
              key={project.id}
              className="flex flex-col items-center gap-1 w-24 cursor-pointer group p-1 rounded hover:bg-[var(--selection-bg)] hover:bg-opacity-20 transition-colors"
              onClick={(e) => {
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                  // Don't let the click bubble to the folder window, which would
                  // re-focus it on top of the window we just opened.
                  e.stopPropagation();
                  handleDoubleClick(project);
                }
              }}
              onDoubleClick={(e) => { e.stopPropagation(); handleDoubleClick(project); }}
            >
              <div className="p-1">
                {project.icon}
              </div>
              <span className="text-xs text-center text-[var(--window-text)] group-hover:text-[var(--selection-bg)] break-words w-full font-medium">
                {project.name}
              </span>
              {project.id === 'super-kick-squad' && (
                <a href="/super-kick-squad" target="_blank" rel="noopener noreferrer" className="text-[9px] text-emerald-500 hover:underline mt-0.5" onClick={(e) => e.stopPropagation()}>
                  /super-kick-squad ↗
                </a>
              )}
              {project.id === 'tiny-turbo' && (
                <a href="/tiny-turbo" target="_blank" rel="noopener noreferrer" className="text-[9px] text-violet-500 hover:underline mt-0.5" onClick={(e) => e.stopPropagation()}>
                  /tiny-turbo ↗
                </a>
              )}
              {project.id === 'studforge' && (
                <a
                  href="/studforge"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[9px] text-yellow-400 hover:underline mt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  /studforge ↗
                </a>
              )}
              {project.id === 'shardfall' && (
                <a
                  href="/shardfall"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[9px] text-sky-500 hover:underline mt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  /shardfall ↗
                </a>
              )}
              {project.id === 'starwing' && (
                <a
                  href="/starwing"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[9px] text-emerald-400 hover:underline mt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  /starwing ↗
                </a>
              )}
              {project.id === 'franklin' && (
                <a
                  href="/franklin"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[9px] text-orange-500 hover:underline mt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  /franklin ↗
                </a>
              )}
              {project.id === 'hole-haul' && (
                <a
                  href="/hole-haul"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[9px] text-green-500 hover:underline mt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  /hole-haul ↗
                </a>
              )}
              {project.id === 'primal-hunt' && (
                <a
                  href="/map-mobile-game/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[9px] text-green-400 hover:underline mt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  /map-mobile-game ↗
                </a>
              )}
              {project.id === 'primal-hunt-3d' && (
                <a
                  href="/primal-hunt-3d"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[9px] text-orange-400 hover:underline mt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  /primal-hunt-3d ↗
                </a>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Status bar */}
      <div className="flex items-center px-2 py-1 border-t border-[var(--button-shadow)] bg-[var(--button-face)]">
        <span className="text-xs text-[var(--window-text)]">{projects.length} items</span>
      </div>
    </div>
  );
}
