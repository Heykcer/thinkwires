import React from 'react';

const BlogPagination = ({
  currentPage = 1,
  totalItems = 0,
  itemsPerPage = 6,
  onPageChange,
}) => {
  const totalPages = Math.ceil(totalItems / itemsPerPage);
  if (!totalItems || totalPages <= 1) return null;

  const startItem = (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, totalItems);
  const pageNumbers = Array.from({ length: totalPages }, (_, i) => i + 1);

  return (
    <div className="BlogPagination-figmaContainer">
      <div className="BlogPagination-figmaSummary">
        Showing <strong>{startItem}–{endItem}</strong> of{' '}
        <strong>{totalItems}</strong> verified engineering reports
      </div>

      <div className="BlogPagination-figmaControls">
        <button
          onClick={() => onPageChange && onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          className="BlogPagination-figmaArrowBtn"
          aria-label="Previous Page"
        >
          ‹
        </button>

        <div className="BlogPagination-figmaPages">
          {pageNumbers.map((page) => (
            <button
              key={page}
              onClick={() => onPageChange && onPageChange(page)}
              className={`BlogPagination-figmaPageBtn ${currentPage === page ? 'is-active' : ''}`}
            >
              {page}
            </button>
          ))}
        </div>

        <button
          onClick={() => onPageChange && onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          className="BlogPagination-figmaArrowBtn"
          aria-label="Next Page"
        >
          ›
        </button>
      </div>
    </div>
  );
};

export default BlogPagination;
