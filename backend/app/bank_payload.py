from decimal import Decimal, InvalidOperation


def received_amount(data):
    """Only accept positive integral VND from an incoming bank record."""
    if not isinstance(data, dict):
        return None
    transactions = data.get("transactions")
    nested = transactions[0] if isinstance(transactions, list) and transactions and isinstance(transactions[0], dict) else {}
    if str(data.get("transferType", nested.get("transferType", "in"))).lower() != "in":
        return None
    value = next((source[key] for source, keys in ((data, ("amount", "transferAmount", "amount_in")), (nested, ("amount", "transferAmount"))) for key in keys if key in source), None)
    if isinstance(value, bool):
        return None
    try:
        amount = Decimal(str(value))
        if not amount.is_finite() or amount != amount.to_integral_value() or not 0 < amount <= 10**12:
            return None
        return int(amount)
    except (InvalidOperation, TypeError, ValueError):
        return None
