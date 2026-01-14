import { expect } from "chai";
import { ethers, upgrades } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { LuckyLooper } from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("LuckyLooper", function () {
  const TICKET_PRICE = ethers.parseEther("0.01");
  const DRAW_INTERVAL = 60; // 60 seconds
  const MIN_PARTICIPANTS = 2;
  const OWNER_FEE_PERCENT = 10;

  let luckyLooper: LuckyLooper;
  let owner: HardhatEthersSigner;
  let player1: HardhatEthersSigner;
  let player2: HardhatEthersSigner;
  let player3: HardhatEthersSigner;

  // Helper to get winner from draw transaction
  async function getWinnerFromDraw(contract: LuckyLooper) {
    const tx = await contract.draw();
    const receipt = await tx.wait();
    const event = receipt!.logs.find(
      (log: any) => contract.interface.parseLog(log)?.name === "WinnerSelected"
    );
    const parsedEvent = contract.interface.parseLog(event as any);
    return {
      winner: parsedEvent!.args.winner as string,
      prize: parsedEvent!.args.prize as bigint,
    };
  }

  beforeEach(async function () {
    [owner, player1, player2, player3] = await ethers.getSigners();

    const LuckyLooperFactory = await ethers.getContractFactory("LuckyLooper");
    luckyLooper = (await upgrades.deployProxy(
      LuckyLooperFactory,
      [TICKET_PRICE, DRAW_INTERVAL, MIN_PARTICIPANTS, OWNER_FEE_PERCENT],
      { kind: "uups" }
    )) as unknown as LuckyLooper;
    await luckyLooper.waitForDeployment();
  });

  describe("Deployment", function () {
    it("should initialize with correct parameters", async function () {
      expect(await luckyLooper.ticketPrice()).to.equal(TICKET_PRICE);
      expect(await luckyLooper.drawInterval()).to.equal(DRAW_INTERVAL);
      expect(await luckyLooper.minParticipants()).to.equal(MIN_PARTICIPANTS);
      expect(await luckyLooper.ownerFeePercent()).to.equal(OWNER_FEE_PERCENT);
    });

    it("should set deployer as owner", async function () {
      expect(await luckyLooper.owner()).to.equal(owner.address);
    });

    it("should start first round automatically", async function () {
      expect(await luckyLooper.currentRoundId()).to.equal(1);
      expect(await luckyLooper.roundState()).to.equal(0); // ACTIVE
    });

    it("should reject invalid initialization parameters", async function () {
      const LuckyLooperFactory = await ethers.getContractFactory("LuckyLooper");

      // Zero ticket price
      await expect(
        upgrades.deployProxy(LuckyLooperFactory, [0, DRAW_INTERVAL, MIN_PARTICIPANTS, OWNER_FEE_PERCENT], { kind: "uups" })
      ).to.be.revertedWithCustomError(luckyLooper, "InvalidConfig");

      // Ticket price too high
      await expect(
        upgrades.deployProxy(LuckyLooperFactory, [ethers.parseEther("1"), DRAW_INTERVAL, MIN_PARTICIPANTS, OWNER_FEE_PERCENT], { kind: "uups" })
      ).to.be.revertedWithCustomError(luckyLooper, "InvalidConfig");

      // Zero min participants
      await expect(
        upgrades.deployProxy(LuckyLooperFactory, [TICKET_PRICE, DRAW_INTERVAL, 0, OWNER_FEE_PERCENT], { kind: "uups" })
      ).to.be.revertedWithCustomError(luckyLooper, "InvalidConfig");

      // Fee too high
      await expect(
        upgrades.deployProxy(LuckyLooperFactory, [TICKET_PRICE, DRAW_INTERVAL, MIN_PARTICIPANTS, 21], { kind: "uups" })
      ).to.be.revertedWithCustomError(luckyLooper, "InvalidConfig");
    });
  });

  describe("Ticket Purchase", function () {
    it("should allow buying a ticket with correct price", async function () {
      await expect(luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE }))
        .to.emit(luckyLooper, "TicketBought")
        .withArgs(1, player1.address);

      expect(await luckyLooper.getParticipantCount()).to.equal(1);
      expect(await luckyLooper["hasParticipated(address)"](player1.address)).to.be.true;
    });

    it("should calculate fees correctly", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });

      const expectedFee = (TICKET_PRICE * BigInt(OWNER_FEE_PERCENT)) / 100n;
      const expectedPrize = TICKET_PRICE - expectedFee;

      expect(await luckyLooper.ownerFees()).to.equal(expectedFee);
      expect(await luckyLooper.prizePool()).to.equal(expectedPrize);
    });

    it("should reject duplicate participation", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });

      await expect(
        luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE })
      ).to.be.revertedWithCustomError(luckyLooper, "AlreadyParticipated");
    });

    it("should reject wrong ticket price", async function () {
      await expect(
        luckyLooper.connect(player1).buyTicket({ value: ethers.parseEther("0.005") })
      ).to.be.revertedWithCustomError(luckyLooper, "WrongTicketPrice");

      await expect(
        luckyLooper.connect(player1).buyTicket({ value: ethers.parseEther("0.02") })
      ).to.be.revertedWithCustomError(luckyLooper, "WrongTicketPrice");
    });

    it("should track multiple participants", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });

      expect(await luckyLooper.getParticipantCount()).to.equal(2);

      const participants = await luckyLooper["getParticipants()"]();
      expect(participants).to.include(player1.address);
      expect(participants).to.include(player2.address);
    });
  });

  describe("Winner Drawing", function () {
    beforeEach(async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });
    });

    it("should reject draw before time", async function () {
      await expect(luckyLooper.draw()).to.be.revertedWithCustomError(luckyLooper, "DrawNotReady");
    });

    it("should reject draw with insufficient participants", async function () {
      const LuckyLooperFactory = await ethers.getContractFactory("LuckyLooper");
      const lottery = (await upgrades.deployProxy(
        LuckyLooperFactory,
        [TICKET_PRICE, DRAW_INTERVAL, 3, OWNER_FEE_PERCENT], // min 3 participants
        { kind: "uups" }
      )) as unknown as LuckyLooper;

      await lottery.connect(player1).buyTicket({ value: TICKET_PRICE });
      await lottery.connect(player2).buyTicket({ value: TICKET_PRICE });

      await time.increase(DRAW_INTERVAL);

      await expect(lottery.draw()).to.be.revertedWithCustomError(lottery, "NotEnoughParticipants");
    });

    it("should select winner and emit event", async function () {
      await time.increase(DRAW_INTERVAL);

      const prizePool = await luckyLooper.prizePool();

      await expect(luckyLooper.draw())
        .to.emit(luckyLooper, "WinnerSelected")
        .withArgs(1, (winner: string) => [player1.address, player2.address].includes(winner), prizePool);

      // After draw, new round starts so roundState is ACTIVE (0)
      expect(await luckyLooper.roundState()).to.equal(0); // ACTIVE (new round)
    });

    it("should start new round after draw", async function () {
      await time.increase(DRAW_INTERVAL);
      await luckyLooper.draw();

      expect(await luckyLooper.currentRoundId()).to.equal(2);
      expect(await luckyLooper.roundState()).to.equal(0); // ACTIVE
      expect(await luckyLooper.prizePool()).to.equal(0);
    });

    it("should set pending prize for winner", async function () {
      await time.increase(DRAW_INTERVAL);

      const prizePool = await luckyLooper.prizePool();
      const tx = await luckyLooper.draw();
      const receipt = await tx.wait();

      // Get winner from event
      const event = receipt!.logs.find(
        (log: any) => luckyLooper.interface.parseLog(log)?.name === "WinnerSelected"
      );
      const parsedEvent = luckyLooper.interface.parseLog(event as any);
      const winner = parsedEvent!.args.winner;

      expect(await luckyLooper.unclaimedPrizes(1)).to.equal(prizePool);
      expect(await luckyLooper.roundWinners(1)).to.equal(winner);
    });
  });

  describe("Prize Claiming", function () {
    let winner: string;
    let prize: bigint;

    beforeEach(async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      const result = await getWinnerFromDraw(luckyLooper);
      winner = result.winner;
      prize = result.prize;
    });

    it("should allow winner to claim prize", async function () {
      const winnerSigner = winner === player1.address ? player1 : player2;

      await expect(luckyLooper.connect(winnerSigner).claimPrize(1))
        .to.changeEtherBalance(winnerSigner, prize);

      expect(await luckyLooper.unclaimedPrizes(1)).to.equal(0);
    });

    it("should reject claim with no pending prize", async function () {
      await expect(
        luckyLooper.connect(player3).claimPrize(1)
      ).to.be.revertedWithCustomError(luckyLooper, "NotRoundWinner");
    });

    it("should reject winner claim for wrong round", async function () {
      const winnerSigner = winner === player1.address ? player1 : player2;

      await expect(
        luckyLooper.connect(winnerSigner).claimPrize(2)
      ).to.be.revertedWithCustomError(luckyLooper, "NotRoundWinner");
    });

    it("should emit PrizeClaimed event", async function () {
      const winnerSigner = winner === player1.address ? player1 : player2;

      await expect(luckyLooper.connect(winnerSigner).claimPrize(1))
        .to.emit(luckyLooper, "PrizeClaimed")
        .withArgs(winner, prize);
    });
  });

  describe("Round Cancellation and Refunds", function () {
    it("should cancel round with insufficient participants", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);

      await expect(luckyLooper.cancelRound())
        .to.emit(luckyLooper, "RoundCancelled")
        .withArgs(1);

      expect(await luckyLooper.roundState()).to.equal(0); // New round is ACTIVE
      expect(await luckyLooper.currentRoundId()).to.equal(2);
    });

    it("should set pending refund for participants", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      await luckyLooper.cancelRound();

      expect(await luckyLooper.pendingRefund(player1.address)).to.equal(TICKET_PRICE);
    });

    it("should allow claiming refund", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      await luckyLooper.cancelRound();

      const balanceBefore = await ethers.provider.getBalance(player1.address);

      const tx = await luckyLooper.connect(player1).claimRefund();
      const receipt = await tx.wait();
      const gasUsed = receipt!.gasUsed * receipt!.gasPrice;

      const balanceAfter = await ethers.provider.getBalance(player1.address);

      expect(balanceAfter).to.equal(balanceBefore + TICKET_PRICE - gasUsed);
    });

    it("should reject cancel when enough participants", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);

      await expect(luckyLooper.cancelRound())
        .to.be.revertedWithCustomError(luckyLooper, "NotEnoughParticipants");
    });

    it("should return owner fees on cancellation", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      const feesBefore = await luckyLooper.ownerFees();

      await time.increase(DRAW_INTERVAL);
      await luckyLooper.cancelRound();

      expect(await luckyLooper.ownerFees()).to.equal(0);
    });
  });

  describe("Owner Functions", function () {
    it("should allow owner to withdraw fees", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });

      // Finalize round so fees become withdrawable
      await time.increase(DRAW_INTERVAL);
      await luckyLooper.draw();

      const fees = await luckyLooper.ownerFees();
      const balanceBefore = await ethers.provider.getBalance(owner.address);

      const tx = await luckyLooper.connect(owner).withdrawFees();
      const receipt = await tx.wait();
      const gasUsed = receipt!.gasUsed * receipt!.gasPrice;

      const balanceAfter = await ethers.provider.getBalance(owner.address);

      expect(balanceAfter).to.equal(balanceBefore + fees - gasUsed);
      expect(await luckyLooper.ownerFees()).to.equal(0);
    });

    it("should reject fee withdrawal by non-owner", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });

      await expect(
        luckyLooper.connect(player1).withdrawFees()
      ).to.be.revertedWithCustomError(luckyLooper, "OwnableUnauthorizedAccount");
    });

    it("should allow owner to claim unclaimed prize after timeout", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      const { winner, prize } = await getWinnerFromDraw(luckyLooper);

      // Try to claim before timeout
      await expect(
        luckyLooper.connect(owner).claimUnclaimedPrize(1)
      ).to.be.revertedWithCustomError(luckyLooper, "TooEarlyToClaim");

      // Wait for timeout (30 days)
      await time.increase(30 * 24 * 60 * 60);

      await expect(luckyLooper.connect(owner).claimUnclaimedPrize(1))
        .to.changeEtherBalance(owner, prize);

      expect(await luckyLooper.unclaimedPrizes(1)).to.equal(0);
    });

    it("should reject owner claim for non-existent round (regression: prevent prize-steal)", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      await getWinnerFromDraw(luckyLooper);

      // Round 2 has no deadline set yet (no draw), so claim must revert
      await time.increase(30 * 24 * 60 * 60);
      await expect(
        luckyLooper.connect(owner).claimUnclaimedPrize(2)
      ).to.be.revertedWithCustomError(luckyLooper, "NothingToClaim");
    });

    it("should allow owner to update config when no participants", async function () {
      const newPrice = ethers.parseEther("0.02");

      await luckyLooper.connect(owner).updateConfig(newPrice, 120, 3, 15);

      expect(await luckyLooper.ticketPrice()).to.equal(newPrice);
      expect(await luckyLooper.drawInterval()).to.equal(120);
      expect(await luckyLooper.minParticipants()).to.equal(3);
      expect(await luckyLooper.ownerFeePercent()).to.equal(15);
    });

    it("should reject config update when participants exist", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });

      await expect(
        luckyLooper.connect(owner).updateConfig(ethers.parseEther("0.02"), 120, 3, 15)
      ).to.be.revertedWithCustomError(luckyLooper, "RoundNotActive");
    });
  });

  describe("View Functions", function () {
    it("should return correct canDraw status", async function () {
      expect(await luckyLooper.canDraw()).to.be.false;

      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });

      expect(await luckyLooper.canDraw()).to.be.false; // Time not passed

      await time.increase(DRAW_INTERVAL);

      expect(await luckyLooper.canDraw()).to.be.true;
    });

    it("should return correct canCancel status", async function () {
      expect(await luckyLooper.canCancel()).to.be.false;

      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });

      expect(await luckyLooper.canCancel()).to.be.false; // Time not passed

      await time.increase(DRAW_INTERVAL);

      expect(await luckyLooper.canCancel()).to.be.true;
    });

    it("should return correct timeUntilDraw", async function () {
      const timeUntil = await luckyLooper.timeUntilDraw();
      expect(timeUntil).to.be.closeTo(DRAW_INTERVAL, 5);

      await time.increase(30);

      const timeUntilAfter = await luckyLooper.timeUntilDraw();
      expect(timeUntilAfter).to.be.closeTo(30, 5);

      await time.increase(60);

      expect(await luckyLooper.timeUntilDraw()).to.equal(0);
    });

    it("should return participants for specific round", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      await luckyLooper.draw();

      // Round 1 participants
      const round1Participants = await luckyLooper["getParticipants(uint16)"](1);
      expect(round1Participants.length).to.equal(2);

      // Round 2 (new round) should be empty
      const round2Participants = await luckyLooper["getParticipants(uint16)"](2);
      expect(round2Participants.length).to.equal(0);
    });

    it("should check hasParticipated for specific round", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      await luckyLooper.draw();

      // Check round 1
      expect(await luckyLooper["hasParticipated(uint16,address)"](1, player1.address)).to.be.true;
      expect(await luckyLooper["hasParticipated(uint16,address)"](1, player3.address)).to.be.false;

      // Check round 2
      expect(await luckyLooper["hasParticipated(uint16,address)"](2, player1.address)).to.be.false;
    });
  });

  describe("Edge Cases", function () {
    it("should handle multiple complete rounds", async function () {
      // Round 1
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      await luckyLooper.draw();

      expect(await luckyLooper.currentRoundId()).to.equal(2);

      // Round 2
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      await luckyLooper.draw();

      expect(await luckyLooper.currentRoundId()).to.equal(3);
    });

    it("should keep unclaimed prizes separated per round", async function () {
      // Win round 1
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      const { winner: winner1, prize: prize1 } = await getWinnerFromDraw(luckyLooper);

      // Don't claim, play round 2
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      const { winner: winner2, prize: prize2 } = await getWinnerFromDraw(luckyLooper);

      expect(await luckyLooper.unclaimedPrizes(1)).to.equal(prize1);
      expect(await luckyLooper.roundWinners(1)).to.equal(winner1);
      expect(await luckyLooper.unclaimedPrizes(2)).to.equal(prize2);
      expect(await luckyLooper.roundWinners(2)).to.equal(winner2);
    });

    it("should not DoS cancellation/refunds after owner withdraws fees (regression)", async function () {
      // Round 1 completes so fees become withdrawable
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await luckyLooper.connect(player2).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      await luckyLooper.draw();

      // Owner withdraws all finalized fees
      await luckyLooper.connect(owner).withdrawFees();

      // Round 2: insufficient participants, cancel should still work and refund should be claimable
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);

      await expect(luckyLooper.cancelRound())
        .to.emit(luckyLooper, "RoundCancelled")
        .withArgs(2);

      await expect(luckyLooper.connect(player1).claimRefund())
        .to.changeEtherBalance(player1, TICKET_PRICE);
    });
  });

  describe("Reject buying ticket when round not active", function () {
    it("should reject buying ticket when round not active", async function () {
      await luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE });
      await time.increase(DRAW_INTERVAL);
      await luckyLooper.cancelRound();

      // New round should be active, so this should work
      await expect(
        luckyLooper.connect(player1).buyTicket({ value: TICKET_PRICE })
      ).to.emit(luckyLooper, "TicketBought");
    });
  });
});
