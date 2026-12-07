import { Clock, MoonStar, Shuffle, type LucideIcon } from "lucide-react";
import { IconContainer, type IconTone } from "./icon-container";
import styles from "./welcome.module.css";

interface ProblemItem {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  tone: IconTone;
}

const PROBLEM_ITEMS: readonly ProblemItem[] = [
  {
    id: "waiting-in-line",
    title: "Waiting in line",
    description:
      "A busy desk means a wait, even for something as small as a class time.",
    icon: Clock,
    tone: "primary",
  },
  {
    id: "different-answers",
    title: "Different answers",
    description:
      "Ask two people and you can hear two different answers.",
    icon: Shuffle,
    tone: "secondary",
  },
  {
    id: "closed-means-silence",
    title: "Closed means silence",
    description: "Evening questions wait until the desk opens again.",
    icon: MoonStar,
    tone: "tertiary",
  },
];

export function ProblemSection() {
  return (
    <section
      className={styles.problemSection}
      aria-labelledby="problem-heading"
    >
      <div className={styles.container}>
        <div className={styles.sectionHeader}>
          <h2 id="problem-heading" className={styles.sectionHeadline}>
            Simple questions should not need a queue.
          </h2>
          <p className={styles.sectionSubcopy}>
            Getting a straight answer from your gym takes more effort than it
            should.
          </p>
        </div>

        <div className={styles.problemGrid} data-problem-grid="true">
          {PROBLEM_ITEMS.map((item) => (
            <div
              key={item.id}
              className={styles.problemColumn}
              data-problem-column={item.id}
            >
              <IconContainer icon={item.icon} tone={item.tone} />
              <h3 className={styles.problemTitle}>{item.title}</h3>
              <p className={styles.problemDescription}>{item.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
