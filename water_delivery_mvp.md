# Water Delivery Management System (MVP)

## Problem Statement

Local water jar sellers manage operations using: - Paper (rider-level
tracking) - Excel (end-of-day/month reconciliation) - WhatsApp (manual
billing)

This leads to: - Errors and data loss - No real-time visibility - Poor
credit tracking - No inventory clarity - Hard to scale beyond \~250--300
customers

------------------------------------------------------------------------

## Goal

Build a simple, low-friction system for: - Riders to record deliveries and WhatsApp communication
easily - Sellers to track operations and billing - Manually One Click monthly
billing and WhatsApp communication

------------------------------------------------------------------------

## Users

-   Seller (business owner)
-   Rider (delivery agent)
-   Customer (receives water + messages)

------------------------------------------------------------------------

## Core Concepts

Each customer has: - Default water quantity - Assigned route/day - Price
per jar - Running balance

System works on: - Default + Exception model

------------------------------------------------------------------------

## Rider App (MVP Behavior)

### What should happen:

-   Predefined daily route (100--150 customers)
-   Each customer card shows:
    -   Name
    -   Default quantity

Rider actions: - Skip - Add extra jars (+1, +2) - Reduce jars (-1) -
Record empty jar return difference - Add product (tap, stand, new jar,
etc.) - Mark product as: - Paid (cash) - Or add to monthly bill

-   Tap-only UI (no typing)
-   End of route:
    -   Submit summary
    -   Enter total cash collected

### What should NOT happen:

-   No full manual data entry
-   No searching customers
-   No typing inputs
-   No complex forms

------------------------------------------------------------------------

## Delivery Logic

### What should happen:

Delivered = Default Quantity + Adjustments

Only exceptions are recorded.

### What should NOT happen:

-   No manual confirmation for every delivery

------------------------------------------------------------------------

## Product Sales (Accessories)

### What should happen:

-   Add products:
    -   Tap
    -   Stand
    -   New jar
    -   Others
-   Select:
    -   Quantity
    -   Payment type:
        -   Paid now (Cash)
        -   Add to bill

### What should NOT happen:

-   Do not mix with delivery logic
-   No complex inventory workflows

------------------------------------------------------------------------

## Cash Handling

### What should happen:

-   Rider submits total cash collected
-   System compares expected vs actual
-   Seller verifies

### What should NOT happen:

-   Do not skip cash tracking

------------------------------------------------------------------------

## Billing (Monthly)

### What should happen:

-   Auto-generate invoice including:
    -   Jars delivered
    -   Product purchases
    -   Previous balance
    -   Adjustments
-   Send via WhatsApp

### What should NOT happen:

-   No manual Excel billing

------------------------------------------------------------------------

## WhatsApp Notifications

### What should happen:

-   Monthly invoice
-   Delivery confirmation

### What should NOT happen:

-   No spam messaging

------------------------------------------------------------------------

## Inventory

### What should happen:

-   Track:
    -   Jar balance per customer
    -   Product sales count

### What should NOT happen:

-   No complex inventory systems

------------------------------------------------------------------------

## GPS (Optional)

### What should happen:

-   Capture location on first delivery

### What should NOT happen:

-   No manual GPS entry required

------------------------------------------------------------------------

## System Constraints

-   Low-tech riders → simple UX
-   Faster than paper
-   Offline-first
-   Multi-language
-   Minimal training

------------------------------------------------------------------------

## Scale Target

-   Up to 150,000 deliveries/day (future)

------------------------------------------------------------------------

## Business Model (MVP)

### What should happen:

-   Monthly subscription
-   Restrict app if unpaid (dashboard only)

### What should NOT happen:

-   No payment gateway in MVP

------------------------------------------------------------------------

## Key Design Principles

-   Reduce input
-   Use defaults
-   Capture exceptions only
-   Tap-based interactions

------------------------------------------------------------------------

## Final Summary

A simple system replacing: - Paper tracking - Excel billing

With: - Delivery tracking - Cash & credit tracking - Basic inventory -
Manually One Click billing + WhatsApp
