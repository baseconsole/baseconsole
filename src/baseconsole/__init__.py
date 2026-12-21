"""baseconsole: Python SDK for the BaseConsole control plane.

    from baseconsole import BaseConsole

    bc = BaseConsole("http://localhost:8080")
    sb = bc.create_sandbox()
    print(sb.exec(["echo", "hello"]).stdout)
    sb.destroy()
"""

from .client import BaseConsole, BaseConsoleError, BudgetStatus, Checkpoint, ExecResult, Memory, MemoryEntry, Sandbox

__version__ = "0.1.0"
__all__ = ["BaseConsole", "BaseConsoleError", "BudgetStatus", "Checkpoint", "ExecResult", "Memory", "MemoryEntry", "Sandbox"]
