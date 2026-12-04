import React from 'react';
import { describe, it, expect } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import { renderWithProviders } from '../test-utils';
import LifeAtThinkwires from '../../components/JobsComponents/LifeAtThinkwires';

describe('LifeAtThinkwires Component (Comprehensive Culture & Experience Tests)', () => {
  it('renders Hero Section with real team mosaic, headline, description, CTAs, and trust metrics', () => {
    const { container } = renderWithProviders(<LifeAtThinkwires />);

    // Section anchor & container
    const section = container.querySelector('#life-at-thinkwires');
    expect(section).toBeInTheDocument();

    // Main heading
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent(/Great People\.\s*Shared Vision\.\s*Bigger Possibilities\./i);

    // Description
    expect(
      screen.getByText(/Discover the people, collaboration, and experiences that make Thinkwires more than just a workplace\./i)
    ).toBeInTheDocument();

    // CTA buttons
    const meetTeamBtn = screen.getByRole('link', { name: /Meet Our Team/i });
    expect(meetTeamBtn).toBeInTheDocument();
    expect(meetTeamBtn).toHaveAttribute('href', '#team-showcase');

    const exploreCultureBtn = screen.getByRole('link', { name: /Explore Our Culture/i });
    expect(exploreCultureBtn).toBeInTheDocument();
    expect(exploreCultureBtn).toHaveAttribute('href', '#culture-experience');

    // Trust strip
    expect(screen.getByText('500+')).toBeInTheDocument();
    expect(screen.getByText(/Global Corridors/i)).toBeInTheDocument();
    expect(screen.getAllByText('98%').length).toBeGreaterThan(0);
  });

  it('renders Meet Our Team section in a 2-row grid with the exact 6 employees in order and interactive department filters', () => {
    const { container } = renderWithProviders(<LifeAtThinkwires />);

    expect(screen.getByRole('heading', { name: /Meet Our Team/i })).toBeInTheDocument();

    // Verify 2-row grid container and no carousel/marquee
    const grid = container.querySelector('.TW-TeamGrid-container');
    expect(grid).toBeInTheDocument();
    expect(container.querySelector('.TW-TeamCarousel-track')).toBeNull();

    // Verify exact order of the 6 employees
    const renderedNames = Array.from(grid.querySelectorAll('.TW-TeamCard-name')).map((el) =>
      el.textContent.trim()
    );
    expect(renderedNames).toEqual([
      'Naziya Husain',
      'Anju Balyan',
      'Ananya Mehta',
      'Arjun Verma',
      'Meera Iyer',
      'Pooja Sharma',
    ]);

    // Filter tabs
    const allTab = screen.getByRole('tab', { name: /All Team/i });
    const leadershipTab = screen.getByRole('tab', { name: /Leadership/i });
    const recruitmentTab = screen.getByRole('tab', { name: /HR & Recruitment/i });

    expect(allTab).toBeInTheDocument();
    expect(leadershipTab).toBeInTheDocument();
    expect(recruitmentTab).toBeInTheDocument();

    // Complete bio text is rendered on cards
    expect(
      screen.getByText(/With over 14 years in recruitment, headhunting, talent mapping/i)
    ).toBeInTheDocument();

    // Filter interaction: click HR & Recruitment
    fireEvent.click(recruitmentTab);
    expect(screen.getByText('Pooja Sharma')).toBeInTheDocument();
    expect(screen.getByText('Meera Iyer')).toBeInTheDocument();
    expect(screen.queryByText('Naziya Husain')).toBeNull();

    // Click back to All Team
    fireEvent.click(allTab);
    expect(screen.getByText('Naziya Husain')).toBeInTheDocument();
  });

  it('opens interactive Team Profile Modal on card click and closes with Escape key', () => {
    renderWithProviders(<LifeAtThinkwires />);

    // Click on Ananya Mehta's card
    const ananyaCard = screen.getByRole('button', {
      name: /View profile for Ananya Mehta, Chief Executive Officer \(CEO\)/i,
    });
    fireEvent.click(ananyaCard);

    // Modal opens
    const dialog = screen.getByRole('dialog', { name: /Ananya Mehta/i });
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText(/Dedicated to building teams that drive real business velocity\./i)).toBeInTheDocument();
    expect(within(dialog).getByText('Executive Search')).toBeInTheDocument();

    // Close via close button
    const closeBtn = screen.getByLabelText(/Close profile modal/i);
    expect(closeBtn).toBeInTheDocument();
    fireEvent.click(closeBtn);
    expect(screen.queryByRole('dialog')).toBeNull();

    // Reopen and close via Escape key
    fireEvent.click(ananyaCard);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders Employee-Centric Culture, Testimonials, Our Culture in Action, and Workplace 3-Card Showcase without Career Blogs', () => {
    const { container } = renderWithProviders(<LifeAtThinkwires />);

    // Employee-Centric Culture & Testimonials (after Meet Our Team)
    expect(
      screen.getByRole('heading', { name: /How Thinkwires Creates an Employee-Centric Culture/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Encourage Diverse Perspectives')).toBeInTheDocument();
    expect(container.querySelectorAll('.TW-CultureCosmos-card').length).toBe(4);
    const nextPillarBtn = screen.getByRole('button', { name: /Next employee-centric commitment/i });
    fireEvent.click(nextPillarBtn);
    expect(container.querySelectorAll('.TW-CultureCosmos-card')[2]).toHaveClass(
      'TW-CultureCosmos-card--center'
    );
    expect(screen.getByRole('heading', { name: /Employee Testimonials/i })).toBeInTheDocument();
    expect(container.querySelector('.TW-BenefitsTestimonials-track--left')).toBeInTheDocument();
    expect(container.querySelector('.TW-BenefitsTestimonials-track--right')).toBeInTheDocument();
    expect(screen.getAllByText('Sanjana Choudry').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Vishal Kumar').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Manju Sinha').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Amit Choudhary').length).toBeGreaterThan(0);

    // Gallery has no "See the Stories" button
    expect(screen.queryByRole('button', { name: /See the Stories/i })).toBeNull();

    // Culture Themes
    expect(screen.getByRole('heading', { name: /Our Culture in Action/i })).toBeInTheDocument();
    expect(screen.getByText('Collaboration')).toBeInTheDocument();
    expect(screen.getByText('Technology & Innovation')).toBeInTheDocument();
    expect(screen.getByText('Continuous Learning')).toBeInTheDocument();
    expect(screen.getByText('Global Perspectives')).toBeInTheDocument();
    expect(screen.getByText('Community & CSR')).toBeInTheDocument();

    // Workplace Environment 3-Card Showcase
    expect(
      screen.getByRole('heading', { name: /Designed for Growth, Autonomy & Purpose/i })
    ).toBeInTheDocument();
    const workplaceCards = container.querySelectorAll('.TW-WorkplaceDeck-card');
    expect(workplaceCards.length).toBe(3);
    expect(
      screen.getByText(/Flat decision-making structures with direct leadership accessibility/i)
    ).toBeInTheDocument();
    fireEvent.click(workplaceCards[0]);
    expect(workplaceCards[0]).toHaveClass('TW-WorkplaceDeck-card--center');

    // Career Blogs & Insights removed
    expect(screen.queryByRole('heading', { name: /Career Blogs & Insights/i })).toBeNull();
  });

  it('renders Photo Gallery with Lightbox modal and navigation controls', () => {
    const { container } = renderWithProviders(<LifeAtThinkwires />);

    expect(screen.getByRole('heading', { name: /Life at Thinkwires Gallery/i })).toBeInTheDocument();

    const galleryCards = container.querySelectorAll('.TW-GalleryCard-root');
    expect(galleryCards.length).toBeGreaterThanOrEqual(5);

    // Open first photo
    fireEvent.click(galleryCards[0]);

    const lightbox = screen.getByRole('dialog', { name: /Thinkwires Global Delivery Floor/i });
    expect(lightbox).toBeInTheDocument();
    expect(within(lightbox).getByText(/Photo 1 of/i)).toBeInTheDocument();

    // Navigate next
    const nextBtn = screen.getByLabelText(/Next photo/i);
    fireEvent.click(nextBtn);
    expect(within(lightbox).getByText(/Photo 2 of/i)).toBeInTheDocument();

    // Arrow keys
    fireEvent.keyDown(window, { key: 'ArrowLeft', code: 'ArrowLeft' });
    expect(within(lightbox).getByText(/Photo 1 of/i)).toBeInTheDocument();

    // Close lightbox
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders Closing CTA with functional Explore Careers & Contact navigation', () => {
    renderWithProviders(<LifeAtThinkwires />);

    expect(
      screen.getByRole('heading', { name: /Your Next Chapter Starts Here\./i })
    ).toBeInTheDocument();

    const jobsBtn = screen.getByRole('link', { name: /Explore Open Positions/i });
    expect(jobsBtn).toBeInTheDocument();
    expect(jobsBtn).toHaveAttribute('href', '/jobs');

    const contactBtn = screen.getByRole('link', { name: /Contact Our Team/i });
    expect(contactBtn).toBeInTheDocument();
    expect(contactBtn).toHaveAttribute('href', '/contact');
  });
});
