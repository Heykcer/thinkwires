import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import useLenisScroll from '../../hooks/useLenisScroll';

/**
 * ScrollAnimationManager
 * Delivers smooth, subtle viewport reveal animations across all sections,
 * cards, headings, and feature blocks as the user scrolls.
 * Respects prefers-reduced-motion and preserves above-the-fold content immediately.
 */

const TARGET_SELECTORS = [
  // --- Homepage ---
  '.TechStack-techStackSection',
  '.About-aboutContent',
  '.About-aboutVisual',
  '.About-statBox',
  '.Capabilities-header',
  '.Capabilities-card',
  '.Openings-header',
  '.Openings-card',
  '.Process-header',
  '.Process-card',
  '.StatsJourney-header',
  '.StatsJourney-statCard',
  '.StatsJourney-timelineCard',
  '.StatsJourney-spineCard',
  '.StatsJourney-spineSection',
  '.Industries-header',
  '.Industries-carouselWrapper',
  '.Reports-header',
  '.Reports-carouselWrapper',
  '.CTA-card',

  // --- About Page ---
  '.AboutHero-content',
  '.AboutHero-mediaWrapper',
  '.StatsStrip-card',
  '.StatsStrip-item',
  '.CompanyOverview-section',
  '.CompanyOverview-container',
  '.AggregatorModel-header',
  '.AggregatorModel-card',
  '.Philosophy-panel',
  '.Philosophy-metricCard',
  '.LeadershipTeam-header',
  '.LeadershipTeam-card',
  '.GrowthTimeline-header',
  '.GrowthTimeline-card',
  '.MilestoneCard-card',
  '.Methodology-header',
  '.Methodology-card',
  '.AboutCTA-container',

  // --- Jobs Page ---
  '.JobsHero-container',
  '.JobSearch-floatingCard',
  '.FeaturedPositions-header',
  '.JobCard-card',
  '.TalentBench-card',
  '.JobsStats-figmaContainer',
  '.JobsStats-metricBox',
  '.CareerBenefits-card',
  '.CareerInsights-card',
  '.CandidateFAQs-card',

  // --- Bench / Talent Cloud Page ---
  '.BenchHero-container',
  '.BenchFilter-wrapper',
  '.BenchFilterBar-container',
  '.BenchCard-card',
  '.BenchGrid-grid > *',
  '.BenchDossierFeatures-card',
  '.BenchGates-gateRow',
  '.BenchRequisitionCTA-card',
  '.BenchCta-card',

  // --- Blog Page ---
  '.BlogHero-container',
  '.BlogFilters-wrapper',
  '.FeaturedArticle-card',
  '.BlogGrid-card',
  '.BlogGrid-articleCard',
  '.ResearchCollective-card',
  '.NewsletterCTA-card',
  '.ContactCTA-card',

  // --- Contact Page ---
  '.ContactHero-container',
  '.ContactChannels-card',
  '.ContactForm-wrapper',
  '.ContactFormSection-asideCard',
  '.ContactOffices-card',
  '.ContactFAQ-card',

  // --- Industries Page ---
  '.IndustriesHero-container',
  '.SectorCatalog-header',
  '.SectorCatalog-card',
  '.SectorCatalog-grid > *',
  '.FeatureComparison-tableCard',
  '.FeatureComparison-container',
  '.CaseStudies-card',
  '.CaseStudies-grid > *',
  '.CapabilityBriefing-card',

  // --- Staff Augmentation Page ---
  '.StaffAug-heroCard',
  '.StaffAug-sectionHeader',
  '.StaffAug-pillarCard',
  '.StaffAug-benefitCard',
  '.StaffAug-benefitsGrid > *',
  '.StaffAug-tableWrapper',
  '.StaffAug-spotlightBanner',
  '.StaffAug-governanceCard',
  '.StaffAug-faqItem',
  '.StaffAug-consultationCard',

  // --- Permanent Staffing Page ---
  '.PermStaff-heroCard',
  '.PermStaff-pillarsHeaderRow',
  '.PermStaff-pillarCard',
  '.PermStaff-rolesHeaderRow',
  '.PermStaff-roleCard',
  '.PermStaff-processCard',
  '.PermStaff-faqItem',
  '.PermStaff-consultationCard',

  // --- Payroll Page ---
  '.Payroll-heroCard',
  '.Payroll-sectionHeader',
  '.Payroll-pillarCard',
  '.Payroll-featureCard',
  '.Payroll-featuresGrid > *',
  '.Payroll-beneficiaryCard',
  '.Payroll-consultationCard',

  // --- EOR Page ---
  '.Eor-heroCard',
  '.Eor-kpiCard',
  '.Eor-capabilitiesGrid > *',
  '.Eor-card',
  '.Eor-comparisonTable',
  '.Eor-explanationSection',
  '.Eor-faqItem',
  '.Eor-consultationCard',

  // --- Find Talent Page ---
  '.FindTalent-heroCard',
  '.FindTalent-intakeCard',
  '.FindTalent-benchCard',
  '.FindTalent-proofCard',
  '.FindTalent-proofGrid > *',
  '.FindTalent-comparisonCard',

  // --- Candidate Portal Page ---
  '.CandidatePortal-heroCard',
  '.CandidatePortal-metricCard',
  '.CandidateMetrics-grid > *',
  '.roadmap-card',
  '.pipeline-row-card',
  '.assessment-main-card',
  '.sponsored-upskill-card',
  '.governance-card',
  '.CandidateConcierge-card',
  '.CandidatePayout-card',

  // --- Universal Fallbacks (ensures future & remaining pages are 100% covered) ---
  'main > section:not(.NewHero-heroSection):not([data-no-scroll-reveal])',
  'main > div[class*="-section"]:not(.NewHero-heroSection)',
  '[class*="-sectionHeader"]',
  '[class*="-headerRow"]',
  '[class*="-pillarsGrid"] > *',
  '[class*="-benefitsGrid"] > *',
  '[class*="-rolesGrid"] > *',
  '[class*="-featuresGrid"] > *',
  '[class*="-statsGrid"] > *',
  '[class*="-stripGrid"] > *',
  '[class*="-cardsGrid"] > *',
  '[class*="-grid"]:not(.Navbar-grid):not(.Footer-grid) > [class*="-card"]',
  '[class*="-grid"]:not(.Navbar-grid):not(.Footer-grid) > [class*="-item"]',
];

const ScrollAnimationManager = () => {
  useLenisScroll();
  const location = useLocation();
  const observerRef = useRef(null);

  useEffect(() => {
    const prefersReducedMotion =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Reset scroll to top on route change
    window.scrollTo(0, 0);
    if (window.__lenis) {
      window.__lenis.scrollTo(0, { immediate: true });
    }

    if (prefersReducedMotion || !('IntersectionObserver' in window)) {
      if (prefersReducedMotion) {
        document.documentElement.classList.add('tw-reduced-motion');
      }
      document.documentElement.classList.remove('tw-scroll-anim-ready');
      document.querySelectorAll('.tw-scroll-reveal').forEach((el) => {
        el.classList.remove('tw-scroll-reveal');
        el.classList.add('tw-revealed-done');
      });
      return;
    }

    document.documentElement.classList.add('tw-scroll-anim-ready');

    if (observerRef.current) {
      observerRef.current.disconnect();
    }

    const pendingTimers = new Set();

    const revealElement = (target, obs) => {
      if (
        !target ||
        target.classList.contains('tw-revealed') ||
        target.classList.contains('tw-revealed-done')
      ) {
        return;
      }

      target.classList.add('tw-revealed');
      if (obs) {
        obs.unobserve(target);
      }

      let settled = false;
      const onTransitionEnd = () => {
        if (settled) return;
        settled = true;
        target.classList.remove(
          'tw-scroll-reveal',
          'tw-stagger-0',
          'tw-stagger-1',
          'tw-stagger-2',
          'tw-stagger-3',
          'tw-stagger-4'
        );
        target.classList.add('tw-revealed-done');
        target.removeEventListener('transitionend', onTransitionEnd);
      };

      target.addEventListener('transitionend', onTransitionEnd);
      const fallbackTimer = setTimeout(() => {
        pendingTimers.delete(fallbackTimer);
        onTransitionEnd();
      }, 900);
      pendingTimers.add(fallbackTimer);
    };

    const observer = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            revealElement(entry.target, obs);
          }
        });
      },
      {
        rootMargin: '80px 0px 80px 0px',
        threshold: 0,
      }
    );

    observerRef.current = observer;

    const combinedSelector = TARGET_SELECTORS.join(', ');

    const registerElements = () => {
      const windowHeight =
        window.innerHeight || document.documentElement.clientHeight;
      const elements = Array.from(document.querySelectorAll(combinedSelector));

      elements.forEach((el) => {
        if (
          el.classList.contains('tw-revealed') ||
          el.classList.contains('tw-revealed-done') ||
          el.classList.contains('tw-scroll-reveal')
        ) {
          return;
        }

        // Never hide full-page wrapper sections (e.g., LifeAtThinkwires root)
        if (el.id === 'life-at-thinkwires') {
          el.classList.add('tw-revealed-done');
          return;
        }

        const rect = el.getBoundingClientRect();

        // Reveal immediately if above-the-fold, already scrolled past, or taller than 1.8x viewport
        if (
          rect.top < windowHeight ||
          rect.bottom <= 0 ||
          rect.height > windowHeight * 1.8
        ) {
          el.classList.add('tw-revealed-done');
          return;
        }

        el.classList.add('tw-scroll-reveal');

        const parent = el.parentElement;
        if (parent) {
          const siblings = Array.from(parent.children).filter(
            (c) =>
              c.classList.contains('tw-scroll-reveal') ||
              c.classList.contains('tw-revealed') ||
              c.classList.contains('tw-revealed-done')
          );
          const idx = siblings.indexOf(el);
          if (idx >= 0) {
            el.classList.add(`tw-stagger-${idx % 5}`);
          }
        }

        observer.observe(el);
      });
    };

    // Safety check on scroll/resize so elements can never stay stuck at opacity: 0
    let scrollRafId = null;
    const checkVisiblePending = () => {
      scrollRafId = null;
      const windowHeight =
        window.innerHeight || document.documentElement.clientHeight;
      document.querySelectorAll('.tw-scroll-reveal').forEach((el) => {
        if (el.classList.contains('tw-revealed')) return;
        const rect = el.getBoundingClientRect();
        if (rect.top < windowHeight + 80) {
          revealElement(el, observer);
        }
      });
    };

    const scheduleCheck = () => {
      if (scrollRafId !== null) return;
      scrollRafId = requestAnimationFrame(checkVisiblePending);
    };

    // Run after initial paint and once more after layout settles
    const initRafId = requestAnimationFrame(() => {
      registerElements();
    });
    const timerId = setTimeout(() => {
      registerElements();
      checkVisiblePending();
    }, 80);

    // Observe document.body so route transitions & Suspense swaps are never missed
    const mutationObserver = new MutationObserver(() => {
      registerElements();
      scheduleCheck();
    });

    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });

    window.addEventListener('scroll', scheduleCheck, { passive: true });
    window.addEventListener('resize', scheduleCheck, { passive: true });

    return () => {
      cancelAnimationFrame(initRafId);
      if (scrollRafId !== null) {
        cancelAnimationFrame(scrollRafId);
      }
      clearTimeout(timerId);
      pendingTimers.forEach((id) => clearTimeout(id));
      pendingTimers.clear();
      observer.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('scroll', scheduleCheck);
      window.removeEventListener('resize', scheduleCheck);
    };
  }, [location.pathname]);

  return null;
};

export default ScrollAnimationManager;
