import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { SessionCounters } from "@/components/quiz/session/session-counters"

describe("SessionCounters", () => {
  it("affiche questions, répondues, non répondues et marquées", () => {
    render(<SessionCounters total={230} answered={39} flagged={3} />)

    expect(screen.getByTestId("counter-total")).toHaveTextContent("230")
    expect(screen.getByTestId("counter-answered")).toHaveTextContent("39")
    expect(screen.getByTestId("counter-unanswered")).toHaveTextContent("191")
    expect(screen.getByTestId("counter-flagged")).toHaveTextContent("3")
    expect(screen.getByText("Non répondues")).toBeInTheDocument()
  })
})
