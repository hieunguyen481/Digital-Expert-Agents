"""All backend feature routes under the versioned API prefix."""

from fastapi import APIRouter

from app.api.v1 import (
    agent_cases,
    agent_simulations,
    admin,
    analyses,
    analytics,
    audit,
    case_actions,
    conversations,
    customers,
    demo_switch,
    documents,
    findings,
    jobs,
    loans,
    notifications,
    policies,
    proposals,
    loan_agent_run,
    loan_detail,
    memo,
    reconciliation,
    reports,
    search,
    work_items,
    workflow,
)

router = APIRouter()
router.include_router(admin.router)
router.include_router(analytics.router)
router.include_router(search.router)
router.include_router(agent_simulations.router)
router.include_router(customers.router)
router.include_router(demo_switch.router)
router.include_router(documents.router)
router.include_router(loans.router)
router.include_router(proposals.router)
router.include_router(reconciliation.router)
router.include_router(memo.router)
router.include_router(loan_detail.router)
router.include_router(loan_agent_run.router)
router.include_router(case_actions.router)
router.include_router(workflow.router)
router.include_router(conversations.router)
router.include_router(analyses.router)
router.include_router(findings.router)
router.include_router(reports.router)
router.include_router(jobs.router)
router.include_router(notifications.router)
router.include_router(policies.router)
router.include_router(audit.router)
router.include_router(work_items.router)
router.include_router(agent_cases.router)
router.include_router(agent_cases.benchmark_router)
