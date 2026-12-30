"""add_volunteer_user_id_and_shifts

Revision ID: 7a1f3c2d8e91
Revises: 6f60e81031dc
Create Date: 2026-12-28 22:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "7a1f3c2d8e91"
down_revision: Union[str, None] = "6f60e81031dc"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("volunteers") as batch_op:
        batch_op.add_column(sa.Column("user_id", sa.String(length=64), nullable=True))
        batch_op.create_index("ix_volunteers_user_id", ["user_id"], unique=False)
        batch_op.create_foreign_key(
            "fk_volunteers_user_id_users",
            "users",
            ["user_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "volunteer_shifts",
        sa.Column("id", sa.String(length=96), nullable=False),
        sa.Column("short_id", sa.String(length=48), nullable=False),
        sa.Column("tenant_id", sa.String(length=64), nullable=False),
        sa.Column("volunteer_id", sa.String(length=96), nullable=False),
        sa.Column("user_id", sa.String(length=64), nullable=True),
        sa.Column("ward_code", sa.String(length=16), nullable=False),
        sa.Column("tole_id", sa.String(length=48), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=False), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=False), nullable=True),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column("is_training", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["volunteer_id"], ["volunteers.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "short_id", name="uq_volunteer_shifts_tenant_short_id"),
    )
    op.create_index("ix_volunteer_shifts_tenant_id", "volunteer_shifts", ["tenant_id"], unique=False)
    op.create_index("ix_volunteer_shifts_volunteer_id", "volunteer_shifts", ["volunteer_id"], unique=False)
    op.create_index("ix_volunteer_shifts_tenant_ward", "volunteer_shifts", ["tenant_id", "ward_code"], unique=False)
    op.create_index("ix_volunteer_shifts_tenant_volunteer", "volunteer_shifts", ["tenant_id", "volunteer_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_volunteer_shifts_tenant_volunteer", table_name="volunteer_shifts")
    op.drop_index("ix_volunteer_shifts_tenant_ward", table_name="volunteer_shifts")
    op.drop_index("ix_volunteer_shifts_volunteer_id", table_name="volunteer_shifts")
    op.drop_index("ix_volunteer_shifts_tenant_id", table_name="volunteer_shifts")
    op.drop_table("volunteer_shifts")

    with op.batch_alter_table("volunteers") as batch_op:
        batch_op.drop_constraint("fk_volunteers_user_id_users", type_="foreignkey")
        batch_op.drop_index("ix_volunteers_user_id")
        batch_op.drop_column("user_id")
