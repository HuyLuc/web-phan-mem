from enum import StrEnum


class Role(StrEnum):
    CUSTOMER = "customer"
    ADMIN = "admin"


class ProductStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    ARCHIVED = "archived"


class FileType(StrEnum):
    INSTALLER = "installer"
    UPDATER_BUNDLE = "updater_bundle"


class DepositStatus(StrEnum):
    PENDING = "PENDING"
    PAID = "PAID"
    PAID_MISMATCH = "PAID_MISMATCH"
    EXPIRED = "EXPIRED"


class TransactionType(StrEnum):
    DEPOSIT = "DEPOSIT"
    PURCHASE = "PURCHASE"
    RENEWAL = "RENEWAL"
    UPGRADE = "UPGRADE"
    REFUND_TO_WALLET = "REFUND_TO_WALLET"
    ADMIN_ADJUST = "ADMIN_ADJUST"
    BONUS = "BONUS"
    AFFILIATE_COMMISSION = "AFFILIATE_COMMISSION"


class OrderType(StrEnum):
    NEW = "NEW"
    RENEWAL = "RENEWAL"
    UPGRADE = "UPGRADE"


class DiscountType(StrEnum):
    PERCENT = "PERCENT"
    FIXED_VND = "FIXED_VND"


class OrderStatus(StrEnum):
    COMPLETED = "COMPLETED"
    REFUNDED = "REFUNDED"


class RefundMethod(StrEnum):
    WALLET = "WALLET"
    BANK_TRANSFER = "BANK_TRANSFER"


class LicenseStatus(StrEnum):
    ACTIVE = "active"
    EXPIRED = "expired"
    REVOKED = "revoked"


class MatchStatus(StrEnum):
    MATCHED = "MATCHED"
    MISMATCH_AMOUNT = "MISMATCH_AMOUNT"
    REUSED_QR = "REUSED_QR"
    UNMATCHED = "UNMATCHED"
    DUPLICATE = "DUPLICATE"


class ReportSource(StrEnum):
    WEB = "web_frontend"
    API = "backend_api"
    DESKTOP = "tauri_app"


class ReportStatus(StrEnum):
    OPEN = "open"
    INVESTIGATING = "investigating"
    RESOLVED = "resolved"
