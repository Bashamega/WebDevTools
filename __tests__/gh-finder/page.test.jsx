import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import LabelButton from "@/app/gh-finder/label";
import Pagination from "@/app/gh-finder/pagination";

describe("Label component", () => {
  test("renders label name", () => {
    render(<LabelButton name="Test github label" color="0000ff" />);
    expect(screen.getByText("Test github label")).toBeInTheDocument();
  });

  test("applies label color", () => {
    render(<LabelButton name="Random Color Label" color="123456" />);
    expect(screen.getByRole("button")).toHaveStyle("background-color: #123456");
  });

  test("calls onClick and reflects active state", () => {
    const onClick = jest.fn();
    render(<LabelButton name="bug" color="ff0000" active onClick={onClick} />);
    const btn = screen.getByRole("button");
    expect(btn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalled();
  });
});

describe("Pagination component", () => {
  test("renders navigation with page buttons plus Prev/Next", () => {
    render(
      <Pagination
        currentPage={1}
        setCurrentPage={() => {}}
        resultsPerPage={10}
        totalResults={50}
      />,
    );
    expect(screen.getByRole("navigation")).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(7);
    expect(screen.getByText("Prev")).toBeDisabled();
  });

  test("renders nothing for a single page", () => {
    render(
      <Pagination
        currentPage={1}
        setCurrentPage={() => {}}
        resultsPerPage={10}
        totalResults={5}
      />,
    );
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
