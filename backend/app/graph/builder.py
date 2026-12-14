"""StateGraph wiring."""

from __future__ import annotations

from typing import Optional

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.store.base import BaseStore
from langgraph.types import RetryPolicy

from .nodes.analyse import analyse_batch, merge_analysis
from .nodes.brief import generate_brief
from .nodes.clarify import assess_clarity, clarify
from .nodes.fetch import assess_coverage, fetch_postings
from .nodes.intake import intake
from .nodes.plan import approve_plan, broaden_plan, draft_plan, prepare_refine
from .nodes.review import persist_run, review_brief
from .routing import route_after_clarity, route_after_coverage, route_after_plan_approval, route_after_review
from .state import TalentScoutState


def build_graph(checkpointer: Optional[BaseCheckpointSaver] = None, store: Optional[BaseStore] = None):
    g = StateGraph(TalentScoutState)
    io_retry = RetryPolicy(max_attempts=2)

    g.add_node("intake", intake)
    g.add_node("assess_clarity", assess_clarity)
    g.add_node("clarify", clarify)                      # HITL 1 (interrupt)
    g.add_node("draft_plan", draft_plan)
    g.add_node("approve_plan", approve_plan)            # HITL 2 (interrupt)
    g.add_node("fetch_postings", fetch_postings, retry_policy=io_retry)
    g.add_node("assess_coverage", assess_coverage)
    g.add_node("broaden_plan", broaden_plan)
    g.add_node("analyse_batch", analyse_batch, retry_policy=io_retry)  # parallel workers via Send
    g.add_node("merge_analysis", merge_analysis)
    g.add_node("generate_brief", generate_brief)
    g.add_node("review_brief", review_brief)            # HITL 3 (interrupt)
    g.add_node("prepare_refine", prepare_refine)
    g.add_node("persist_run", persist_run)

    g.add_edge(START, "intake")
    g.add_edge("intake", "assess_clarity")
    g.add_conditional_edges("assess_clarity", route_after_clarity, ["clarify", "draft_plan"])
    g.add_edge("clarify", "assess_clarity")
    g.add_edge("draft_plan", "approve_plan")
    g.add_conditional_edges("approve_plan", route_after_plan_approval, ["fetch_postings", END])
    g.add_edge("fetch_postings", "assess_coverage")
    g.add_conditional_edges("assess_coverage", route_after_coverage, ["broaden_plan", "analyse_batch", "merge_analysis"])
    g.add_edge("broaden_plan", "fetch_postings")
    g.add_edge("analyse_batch", "merge_analysis")
    g.add_edge("merge_analysis", "generate_brief")
    g.add_edge("generate_brief", "review_brief")
    g.add_conditional_edges("review_brief", route_after_review, ["prepare_refine", "persist_run"])
    g.add_edge("prepare_refine", "approve_plan")
    g.add_edge("persist_run", END)

    return g.compile(checkpointer=checkpointer, store=store)
